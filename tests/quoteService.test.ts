import { describe, expect, it } from "vitest";
import { APP_CONFIG } from "../src/config";
import {
  QuoteService,
  QuoteServiceError,
  abs,
  compareAbs,
} from "../src/domain";
import { MemoryStore } from "../src/storage";

function createService(options?: {
  now?: () => Date;
  newQuoteId?: () => string;
}) {
  let seq = 0;
  const store = new MemoryStore(APP_CONFIG.initial_inventory_usd);
  const service = new QuoteService({
    config: APP_CONFIG,
    store,
    now: options?.now ?? (() => new Date("2026-05-14T20:30:00Z")),
    newQuoteId:
      options?.newQuoteId ??
      (() => {
        seq += 1;
        return `q_${seq}`;
      }),
  });
  return { service, store };
}

describe("QuoteService", () => {
  describe("createQuote", () => {
    it("prices ACME BUY using the README example (~100.12)", async () => {
      const { service } = createService();
      const quote = await service.createQuote({
        user_id: "user-1",
        idempotency_key: "abc-123",
        symbol: "ACME",
        side: "BUY",
        quantity: "100",
      });

      expect(quote.price).toBe("100.12");
      expect(quote.inventory_before_usd).toBe("-1000000.00");
      expect(quote.reserved_delta_usd).toBe("-10000.00");
      expect(quote.status).toBe("ACTIVE");
      expect(quote.expires_at).toBe("2026-05-14T20:30:30Z");
    });

    it("is idempotent and does not double-reserve", async () => {
      const { service } = createService();
      const request = {
        user_id: "user-1",
        idempotency_key: "same-key",
        symbol: "ACME",
        side: "BUY",
        quantity: "100",
      } as const;

      const first = await service.createQuote(request);
      const second = await service.createQuote(request);

      expect(second).toEqual(first);
      const risk = service.getRiskState("ACME");
      expect(risk.active_reserved_inventory_usd).toBe("-10000.00");
      expect(risk.effective_inventory_usd).toBe("-1010000.00");
    });

    it("treats same idempotency key on different symbols as separate quotes", async () => {
      const { service } = createService();
      const key = "shared-key";

      const [acme, zeus] = await Promise.all([
        service.createQuote({
          user_id: "user-1",
          idempotency_key: key,
          symbol: "ACME",
          side: "BUY",
          quantity: "100",
        }),
        service.createQuote({
          user_id: "user-1",
          idempotency_key: key,
          symbol: "ZEUS",
          side: "BUY",
          quantity: "40",
        }),
      ]);

      expect(acme.quote_id).not.toBe(zeus.quote_id);
      expect(acme.symbol).toBe("ACME");
      expect(zeus.symbol).toBe("ZEUS");
      expect(acme.reserved_delta_usd).toBe("-10000.00");
      expect(zeus.reserved_delta_usd).toBe("-10000.00");

      // Retries stay scoped to symbol.
      expect(
        await service.createQuote({
          user_id: "user-1",
          idempotency_key: key,
          symbol: "ACME",
          side: "BUY",
          quantity: "100",
        }),
      ).toEqual(acme);
      expect(
        await service.createQuote({
          user_id: "user-1",
          idempotency_key: key,
          symbol: "ZEUS",
          side: "BUY",
          quantity: "40",
        }),
      ).toEqual(zeus);

      expect(service.getRiskState("ACME").active_reserved_inventory_usd).toBe(
        "-10000.00",
      );
      expect(service.getRiskState("ZEUS").active_reserved_inventory_usd).toBe(
        "-10000.00",
      );
    });

    it("rejects idempotent reuse with a different side or quantity", async () => {
      const { service } = createService();
      const first = await service.createQuote({
        user_id: "user-1",
        idempotency_key: "conflict-key",
        symbol: "ACME",
        side: "BUY",
        quantity: "100",
      });

      await expect(
        service.createQuote({
          user_id: "user-1",
          idempotency_key: "conflict-key",
          symbol: "ACME",
          side: "SELL",
          quantity: "100",
        }),
      ).rejects.toMatchObject({ code: "IDEMPOTENCY_CONFLICT" });

      await expect(
        service.createQuote({
          user_id: "user-1",
          idempotency_key: "conflict-key",
          symbol: "ACME",
          side: "BUY",
          quantity: "200",
        }),
      ).rejects.toMatchObject({ code: "IDEMPOTENCY_CONFLICT" });

      // Original reservation unchanged.
      expect(service.getRiskState("ACME").active_reserved_inventory_usd).toBe(
        "-10000.00",
      );
      expect(
        await service.createQuote({
          user_id: "user-1",
          idempotency_key: "conflict-key",
          symbol: "ACME",
          side: "BUY",
          quantity: "100",
        }),
      ).toEqual(first);
    });
    it("rejects unknown symbols and oversized notionals", async () => {
      const { service } = createService();

      await expect(
        service.createQuote({
          user_id: "user-1",
          idempotency_key: "bad-symbol",
          symbol: "NOPE",
          side: "BUY",
          quantity: "100",
        }),
      ).rejects.toMatchObject({ code: "VALIDATION_ERROR" });

      // 600 * 100 = 60_000 > max 50_000
      await expect(
        service.createQuote({
          user_id: "user-1",
          idempotency_key: "too-big",
          symbol: "ACME",
          side: "BUY",
          quantity: "600",
        }),
      ).rejects.toMatchObject({ code: "VALIDATION_ERROR" });
    });

    it("rejects dust notionals that would round to zero reservation", async () => {
      const { service } = createService();

      await expect(
        service.createQuote({
          user_id: "user-1",
          idempotency_key: "dust",
          symbol: "ACME",
          side: "BUY",
          quantity: "0.00001",
        }),
      ).rejects.toMatchObject({ code: "VALIDATION_ERROR" });

      expect(service.getRiskState("ACME").active_reserved_inventory_usd).toBe(
        "0.00",
      );
    });

    it("rejects quotes that would exceed the inventory limit", async () => {
      const { service } = createService();

      // Remaining short capacity from -1M toward -2M is 1M notional.
      // 500 shares * 100 = 50k each; 20 quotes = 1M; 21st should fail.
      for (let i = 0; i < 20; i += 1) {
        await service.createQuote({
          user_id: "user-1",
          idempotency_key: `fill-${i}`,
          symbol: "ACME",
          side: "BUY",
          quantity: "500",
        });
      }

      await expect(
        service.createQuote({
          user_id: "user-1",
          idempotency_key: "over-limit",
          symbol: "ACME",
          side: "BUY",
          quantity: "500",
        }),
      ).rejects.toBeInstanceOf(QuoteServiceError);

      await expect(
        service.createQuote({
          user_id: "user-1",
          idempotency_key: "over-limit",
          symbol: "ACME",
          side: "BUY",
          quantity: "500",
        }),
      ).rejects.toMatchObject({ code: "INVENTORY_LIMIT_EXCEEDED" });
    });
  });

  describe("acceptQuote", () => {
    it("moves reservation into filled inventory and is idempotent", async () => {
      const { service } = createService();
      const quote = await service.createQuote({
        user_id: "user-1",
        idempotency_key: "accept-1",
        symbol: "ACME",
        side: "BUY",
        quantity: "100",
      });

      const accepted = await service.acceptQuote(quote.quote_id);
      expect(accepted.status).toBe("ACCEPTED");

      const risk = service.getRiskState("ACME");
      expect(risk.filled_inventory_usd).toBe("-1010000.00");
      expect(risk.active_reserved_inventory_usd).toBe("0.00");
      expect(risk.effective_inventory_usd).toBe("-1010000.00");

      const acceptedAgain = await service.acceptQuote(quote.quote_id);
      expect(acceptedAgain).toEqual(accepted);
      expect(service.getRiskState("ACME").filled_inventory_usd).toBe(
        "-1010000.00",
      );
    });

    it("serializes accept and idempotent create after TTL without double-fill", async () => {
      let now = new Date("2026-05-14T20:30:00Z");
      const { service, store } = createService({ now: () => now });

      const first = await service.createQuote({
        user_id: "user-1",
        idempotency_key: "ttl-race",
        symbol: "ACME",
        side: "BUY",
        quantity: "100",
      });

      now = new Date("2026-05-14T20:31:00Z");

      const [acceptResult, createResult] = await Promise.all([
        service
          .acceptQuote(first.quote_id)
          .then((quote) => ({ ok: true as const, quote }))
          .catch((error: unknown) => ({ ok: false as const, error })),
        service
          .createQuote({
            user_id: "user-1",
            idempotency_key: "ttl-race",
            symbol: "ACME",
            side: "BUY",
            quantity: "100",
          })
          .then((quote) => ({ ok: true as const, quote }))
          .catch((error: unknown) => ({ ok: false as const, error })),
      ]);

      // Past TTL: accept of the old quote must fail; create may mint a replacement.
      expect(acceptResult.ok).toBe(false);
      if (!acceptResult.ok) {
        expect(acceptResult.error).toMatchObject({ code: "QUOTE_EXPIRED" });
      }
      expect(store.getQuote(first.quote_id)?.status).toBe("EXPIRED");

      expect(createResult.ok).toBe(true);
      if (createResult.ok) {
        expect(createResult.quote.quote_id).not.toBe(first.quote_id);
        expect(createResult.quote.status).toBe("ACTIVE");
      }

      // Only the new reservation (if any) counts — no double-fill of the old quote.
      const risk = service.getRiskState("ACME");
      expect(risk.filled_inventory_usd).toBe("-1000000.00");
      expect(risk.active_reserved_inventory_usd).toBe("-10000.00");
      expect(risk.effective_inventory_usd).toBe("-1010000.00");
    });

    it("serializes accept and idempotent create before TTL without clobbering ACCEPTED", async () => {
      const { service, store } = createService();
      const quote = await service.createQuote({
        user_id: "user-1",
        idempotency_key: "live-race",
        symbol: "ACME",
        side: "BUY",
        quantity: "100",
      });

      const [accepted, replay] = await Promise.all([
        service.acceptQuote(quote.quote_id),
        service.createQuote({
          user_id: "user-1",
          idempotency_key: "live-race",
          symbol: "ACME",
          side: "BUY",
          quantity: "100",
        }),
      ]);

      expect(accepted.status).toBe("ACCEPTED");
      expect(replay.status).toBe("ACCEPTED");
      expect(replay.quote_id).toBe(quote.quote_id);
      expect(store.getQuote(quote.quote_id)?.status).toBe("ACCEPTED");

      const risk = service.getRiskState("ACME");
      expect(risk.filled_inventory_usd).toBe("-1010000.00");
      expect(risk.active_reserved_inventory_usd).toBe("0.00");
      expect(risk.effective_inventory_usd).toBe("-1010000.00");
    });

    it("rejects expired and unknown quotes", async () => {
      let now = new Date("2026-05-14T20:30:00Z");
      const { service, store } = createService({ now: () => now });

      const quote = await service.createQuote({
        user_id: "user-1",
        idempotency_key: "expire-1",
        symbol: "ACME",
        side: "BUY",
        quantity: "100",
      });

      now = new Date("2026-05-14T20:31:00Z");

      await expect(service.acceptQuote(quote.quote_id)).rejects.toMatchObject({
        code: "QUOTE_EXPIRED",
      });
      expect(store.getQuote(quote.quote_id)?.status).toBe("EXPIRED");

      await expect(service.acceptQuote("q_missing")).rejects.toMatchObject({
        code: "UNKNOWN_QUOTE",
      });

      const risk = service.getRiskState("ACME");
      expect(risk.active_reserved_inventory_usd).toBe("0.00");
      expect(risk.effective_inventory_usd).toBe("-1000000.00");
    });

    it("idempotent create after expiry issues a new ACTIVE quote", async () => {
      let now = new Date("2026-05-14T20:30:00Z");
      const { service, store } = createService({ now: () => now });

      const first = await service.createQuote({
        user_id: "user-1",
        idempotency_key: "expire-replay",
        symbol: "ACME",
        side: "BUY",
        quantity: "100",
      });

      now = new Date("2026-05-14T20:31:00Z");

      const replay = await service.createQuote({
        user_id: "user-1",
        idempotency_key: "expire-replay",
        symbol: "ACME",
        side: "BUY",
        quantity: "100",
      });

      expect(store.getQuote(first.quote_id)?.status).toBe("EXPIRED");
      expect(replay.quote_id).not.toBe(first.quote_id);
      expect(replay.status).toBe("ACTIVE");
      expect(replay.expires_at).toBe("2026-05-14T20:31:30Z");
      expect(service.getRiskState("ACME").active_reserved_inventory_usd).toBe(
        "-10000.00",
      );

      const again = await service.createQuote({
        user_id: "user-1",
        idempotency_key: "expire-replay",
        symbol: "ACME",
        side: "BUY",
        quantity: "100",
      });
      expect(again).toEqual(replay);
    });

    it("allows a new payload after the previous quote expires", async () => {
      let now = new Date("2026-05-14T20:30:00Z");
      const { service, store } = createService({ now: () => now });

      const first = await service.createQuote({
        user_id: "user-1",
        idempotency_key: "expire-then-change",
        symbol: "ACME",
        side: "BUY",
        quantity: "100",
      });

      now = new Date("2026-05-14T20:31:00Z");

      const next = await service.createQuote({
        user_id: "user-1",
        idempotency_key: "expire-then-change",
        symbol: "ACME",
        side: "SELL",
        quantity: "50",
      });

      expect(store.getQuote(first.quote_id)?.status).toBe("EXPIRED");
      expect(next.side).toBe("SELL");
      expect(next.quantity).toBe("50");
      expect(next.reserved_delta_usd).toBe("5000.00");
      expect(next.status).toBe("ACTIVE");
    });
  });

  describe("getRiskState", () => {
    it("returns filled, reserved, effective, and limit", async () => {
      const { service } = createService();
      await service.createQuote({
        user_id: "user-1",
        idempotency_key: "risk-1",
        symbol: "ACME",
        side: "BUY",
        quantity: "100",
      });

      expect(service.getRiskState("ACME")).toEqual({
        symbol: "ACME",
        filled_inventory_usd: "-1000000.00",
        active_reserved_inventory_usd: "-10000.00",
        effective_inventory_usd: "-1010000.00",
        inventory_limit_usd: "2000000.00",
      });
    });
  });

  describe("concurrency", () => {
    it("does not allow concurrent creates to exceed the inventory limit", async () => {
      const { service } = createService();

      // Capacity remaining to -2M: 1_000_000. Each BUY 500 shares reserves 50_000.
      // 25 concurrent attempts → at most 20 succeed.
      const attempts = Array.from({ length: 25 }, (_, i) =>
        service
          .createQuote({
            user_id: "user-1",
            idempotency_key: `concurrent-${i}`,
            symbol: "ACME",
            side: "BUY",
            quantity: "500",
          })
          .then((quote) => ({ ok: true as const, quote }))
          .catch((error: unknown) => ({ ok: false as const, error })),
      );

      const results = await Promise.all(attempts);
      const successes = results.filter((r) => r.ok);
      const failures = results.filter((r) => !r.ok);

      expect(successes).toHaveLength(20);
      expect(failures).toHaveLength(5);
      for (const failure of failures) {
        expect(failure.ok).toBe(false);
        if (!failure.ok) {
          expect(failure.error).toMatchObject({
            code: "INVENTORY_LIMIT_EXCEEDED",
          });
        }
      }

      const risk = service.getRiskState("ACME");
      expect(risk.effective_inventory_usd).toBe("-2000000.00");
      expect(
        compareAbs(risk.effective_inventory_usd, risk.inventory_limit_usd),
      ).toBe(0);
      expect(abs(risk.effective_inventory_usd).toFixed(2)).toBe(
        risk.inventory_limit_usd,
      );
    });
  });
});
