import { describe, expect, it } from "vitest";
import { APP_CONFIG } from "../src/config";
import { createApp } from "../src/api";
import { QuoteService } from "../src/domain";
import { MemoryStore } from "../src/storage";

function createTestApp(options?: { now?: () => Date }) {
  let seq = 0;
  const store = new MemoryStore(APP_CONFIG.initial_inventory_usd);
  const service = new QuoteService({
    config: APP_CONFIG,
    store,
    now: options?.now ?? (() => new Date("2026-05-14T20:30:00Z")),
    newQuoteId: () => {
      seq += 1;
      return `q_${seq}`;
    },
  });
  return { app: createApp(service), service, store };
}

describe("HTTP API", () => {
  describe("POST /quotes", () => {
    it("creates an ACME BUY quote near 100.12", async () => {
      const { app } = createTestApp();
      const res = await app.request("/quotes", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          user_id: "user-1",
          idempotency_key: "abc-123",
          symbol: "ACME",
          side: "BUY",
          quantity: "100",
        }),
      });

      expect(res.status).toBe(201);
      await expect(res.json()).resolves.toEqual({
        quote_id: "q_1",
        symbol: "ACME",
        side: "BUY",
        quantity: "100",
        price: "100.12",
        expires_at: "2026-05-14T20:30:30Z",
        inventory_before_usd: "-1000000.00",
        reserved_delta_usd: "-10000.00",
        status: "ACTIVE",
      });
    });

    it("returns the same quote for idempotent creates", async () => {
      const { app } = createTestApp();
      const body = {
        user_id: "user-1",
        idempotency_key: "same-key",
        symbol: "ACME",
        side: "BUY",
        quantity: "100",
      };

      const first = await app.request("/quotes", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(body),
      });
      const second = await app.request("/quotes", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(body),
      });

      expect(first.status).toBe(201);
      expect(second.status).toBe(201);
      expect(await second.json()).toEqual(await first.json());

      const risk = await app.request("/risk/ACME");
      expect(await risk.json()).toMatchObject({
        active_reserved_inventory_usd: "-10000.00",
        effective_inventory_usd: "-1010000.00",
      });
    });

    it("maps validation and inventory-limit errors", async () => {
      const { app } = createTestApp();

      const unknown = await app.request("/quotes", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          user_id: "user-1",
          idempotency_key: "bad",
          symbol: "NOPE",
          side: "BUY",
          quantity: "100",
        }),
      });
      expect(unknown.status).toBe(400);
      expect(await unknown.json()).toMatchObject({
        error: { code: "VALIDATION_ERROR" },
      });

      for (let i = 0; i < 20; i += 1) {
        await app.request("/quotes", {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({
            user_id: "user-1",
            idempotency_key: `fill-${i}`,
            symbol: "ACME",
            side: "BUY",
            quantity: "500",
          }),
        });
      }

      const over = await app.request("/quotes", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          user_id: "user-1",
          idempotency_key: "over",
          symbol: "ACME",
          side: "BUY",
          quantity: "500",
        }),
      });
      expect(over.status).toBe(409);
      expect(await over.json()).toMatchObject({
        error: { code: "INVENTORY_LIMIT_EXCEEDED" },
      });
    });
  });

  describe("POST /quotes/:quote_id/accept", () => {
    it("accepts a quote and updates filled inventory", async () => {
      const { app } = createTestApp();
      const created = await app.request("/quotes", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          user_id: "user-1",
          idempotency_key: "accept-1",
          symbol: "ACME",
          side: "BUY",
          quantity: "100",
        }),
      });
      const quote = await created.json();

      const accepted = await app.request(`/quotes/${quote.quote_id}/accept`, {
        method: "POST",
      });
      expect(accepted.status).toBe(200);
      expect(await accepted.json()).toMatchObject({
        quote_id: quote.quote_id,
        status: "ACCEPTED",
      });

      const again = await app.request(`/quotes/${quote.quote_id}/accept`, {
        method: "POST",
      });
      expect(again.status).toBe(200);

      const risk = await app.request("/risk/ACME");
      expect(await risk.json()).toEqual({
        symbol: "ACME",
        filled_inventory_usd: "-1010000.00",
        active_reserved_inventory_usd: "0.00",
        effective_inventory_usd: "-1010000.00",
        inventory_limit_usd: "2000000.00",
      });
    });

    it("maps unknown and expired quote errors", async () => {
      let now = new Date("2026-05-14T20:30:00Z");
      const { app, store } = createTestApp({ now: () => now });

      const created = await app.request("/quotes", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          user_id: "user-1",
          idempotency_key: "expire-1",
          symbol: "ACME",
          side: "BUY",
          quantity: "100",
        }),
      });
      const quote = await created.json();

      const missing = await app.request("/quotes/q_missing/accept", {
        method: "POST",
      });
      expect(missing.status).toBe(404);
      expect(await missing.json()).toMatchObject({
        error: { code: "UNKNOWN_QUOTE" },
      });

      now = new Date("2026-05-14T20:31:00Z");
      const expired = await app.request(`/quotes/${quote.quote_id}/accept`, {
        method: "POST",
      });
      expect(expired.status).toBe(409);
      expect(await expired.json()).toMatchObject({
        error: { code: "QUOTE_EXPIRED" },
      });
      expect(store.getQuote(quote.quote_id)?.status).toBe("EXPIRED");
    });
  });

  describe("idempotency fixes", () => {
    it("same idempotency key on different symbols creates two independent quotes", async () => {
      const { app } = createTestApp();
      const key = "http-shared-key";

      const [acmeRes, zeusRes] = await Promise.all([
        app.request("/quotes", {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({
            user_id: "user-1",
            idempotency_key: key,
            symbol: "ACME",
            side: "BUY",
            quantity: "100",
          }),
        }),
        app.request("/quotes", {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({
            user_id: "user-1",
            idempotency_key: key,
            symbol: "ZEUS",
            side: "BUY",
            quantity: "40",
          }),
        }),
      ]);

      expect(acmeRes.status).toBe(201);
      expect(zeusRes.status).toBe(201);

      const acme = await acmeRes.json();
      const zeus = await zeusRes.json();

      expect(acme.quote_id).not.toBe(zeus.quote_id);
      expect(acme.symbol).toBe("ACME");
      expect(zeus.symbol).toBe("ZEUS");
      expect(acme.reserved_delta_usd).toBe("-10000.00");
      expect(zeus.reserved_delta_usd).toBe("-10000.00");

      const acmeRisk = await (await app.request("/risk/ACME")).json();
      const zeusRisk = await (await app.request("/risk/ZEUS")).json();
      expect(acmeRisk.active_reserved_inventory_usd).toBe("-10000.00");
      expect(zeusRisk.active_reserved_inventory_usd).toBe("-10000.00");
    });

    it("idempotent create after TTL marks old quote EXPIRED and returns a new ACTIVE quote", async () => {
      let now = new Date("2026-05-14T20:30:00Z");
      const { app, store } = createTestApp({ now: () => now });

      const firstRes = await app.request("/quotes", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          user_id: "user-1",
          idempotency_key: "http-expire-replay",
          symbol: "ACME",
          side: "BUY",
          quantity: "100",
        }),
      });
      const first = await firstRes.json();
      expect(first.status).toBe("ACTIVE");

      now = new Date("2026-05-14T20:31:00Z");

      const replayRes = await app.request("/quotes", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          user_id: "user-1",
          idempotency_key: "http-expire-replay",
          symbol: "ACME",
          side: "BUY",
          quantity: "100",
        }),
      });
      expect(replayRes.status).toBe(201);
      const replay = await replayRes.json();

      expect(store.getQuote(first.quote_id)?.status).toBe("EXPIRED");
      expect(replay.quote_id).not.toBe(first.quote_id);
      expect(replay.status).toBe("ACTIVE");
      expect(replay.expires_at).toBe("2026-05-14T20:31:30Z");

      const risk = await (await app.request("/risk/ACME")).json();
      expect(risk.active_reserved_inventory_usd).toBe("-10000.00");

      const againRes = await app.request("/quotes", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          user_id: "user-1",
          idempotency_key: "http-expire-replay",
          symbol: "ACME",
          side: "BUY",
          quantity: "100",
        }),
      });
      expect(await againRes.json()).toEqual(replay);
    });

    it("returns 409 when idempotency key is reused with a different payload", async () => {
      const { app } = createTestApp();

      const first = await app.request("/quotes", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          user_id: "user-1",
          idempotency_key: "http-conflict",
          symbol: "ACME",
          side: "BUY",
          quantity: "100",
        }),
      });
      expect(first.status).toBe(201);

      const conflict = await app.request("/quotes", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          user_id: "user-1",
          idempotency_key: "http-conflict",
          symbol: "ACME",
          side: "SELL",
          quantity: "100",
        }),
      });
      expect(conflict.status).toBe(409);
      expect(await conflict.json()).toMatchObject({
        error: { code: "IDEMPOTENCY_CONFLICT" },
      });

      const risk = await (await app.request("/risk/ACME")).json();
      expect(risk.active_reserved_inventory_usd).toBe("-10000.00");
    });

    it("rejects invalid JSON and non-string quantity with 400 VALIDATION_ERROR", async () => {
      const { app } = createTestApp();

      const badJson = await app.request("/quotes", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: "{not-json",
      });
      expect(badJson.status).toBe(400);
      expect(await badJson.json()).toMatchObject({
        error: { code: "VALIDATION_ERROR" },
      });

      const badQuantity = await app.request("/quotes", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          user_id: "user-1",
          idempotency_key: "num-qty",
          symbol: "ACME",
          side: "BUY",
          quantity: 100,
        }),
      });
      expect(badQuantity.status).toBe(400);
      expect(await badQuantity.json()).toMatchObject({
        error: { code: "VALIDATION_ERROR" },
      });
    });
  });

  describe("GET /risk/:symbol", () => {
    it("returns risk state for debugging", async () => {
      const { app } = createTestApp();
      const res = await app.request("/risk/ACME");
      expect(res.status).toBe(200);
      expect(await res.json()).toEqual({
        symbol: "ACME",
        filled_inventory_usd: "-1000000.00",
        active_reserved_inventory_usd: "0.00",
        effective_inventory_usd: "-1000000.00",
        inventory_limit_usd: "2000000.00",
      });
    });

    it("returns 400 for unknown symbols", async () => {
      const { app } = createTestApp();
      const res = await app.request("/risk/NOPE");
      expect(res.status).toBe(400);
      expect(await res.json()).toMatchObject({
        error: { code: "VALIDATION_ERROR" },
      });
    });
  });

  describe("concurrent create via HTTP", () => {
    it("does not exceed the inventory limit under concurrent requests", async () => {
      const { app } = createTestApp();

      const results = await Promise.all(
        Array.from({ length: 25 }, (_, i) =>
          app.request("/quotes", {
            method: "POST",
            headers: { "content-type": "application/json" },
            body: JSON.stringify({
              user_id: "user-1",
              idempotency_key: `http-concurrent-${i}`,
              symbol: "ACME",
              side: "BUY",
              quantity: "500",
            }),
          }),
        ),
      );

      const successes = results.filter((r) => r.status === 201);
      const failures = results.filter((r) => r.status === 409);

      expect(successes).toHaveLength(20);
      expect(failures).toHaveLength(5);

      const risk = await (await app.request("/risk/ACME")).json();
      expect(risk.effective_inventory_usd).toBe("-2000000.00");
    });
  });
});
