import { describe, expect, it } from "vitest";
import type { Quote } from "../src/domain";
import {
  computeEffectiveInventory,
  isActiveUnexpiredReservation,
  sumActiveReservedInventory,
} from "../src/domain";

const now = new Date("2026-05-14T20:30:00Z");

function makeQuote(overrides: Partial<Quote>): Quote {
  return {
    quote_id: "q_1",
    user_id: "user-1",
    idempotency_key: "key-1",
    symbol: "ACME",
    side: "BUY",
    quantity: "100",
    price: "100.12",
    expires_at: "2026-05-14T20:31:00Z",
    inventory_before_usd: "-1000000.00",
    reserved_delta_usd: "-10000.00",
    status: "ACTIVE",
    ...overrides,
  };
}

describe("src/domain inventory / effective inventory", () => {
  describe("isActiveUnexpiredReservation", () => {
    it("is true for ACTIVE quotes that expire in the future", () => {
      expect(
        isActiveUnexpiredReservation(
          makeQuote({ expires_at: "2026-05-14T20:31:00Z" }),
          now,
        ),
      ).toBe(true);
    });

    it("is false when expires_at is in the past", () => {
      expect(
        isActiveUnexpiredReservation(
          makeQuote({ expires_at: "2026-05-14T20:29:00Z" }),
          now,
        ),
      ).toBe(false);
    });

    it("is false when expires_at equals now", () => {
      expect(
        isActiveUnexpiredReservation(
          makeQuote({ expires_at: "2026-05-14T20:30:00Z" }),
          now,
        ),
      ).toBe(false);
    });

    it("is false for ACCEPTED and EXPIRED statuses", () => {
      expect(
        isActiveUnexpiredReservation(makeQuote({ status: "ACCEPTED" }), now),
      ).toBe(false);
      expect(
        isActiveUnexpiredReservation(makeQuote({ status: "EXPIRED" }), now),
      ).toBe(false);
    });
  });

  describe("sumActiveReservedInventory", () => {
    it("sums only active unexpired reservations", () => {
      const quotes = [
        makeQuote({
          quote_id: "q_active",
          reserved_delta_usd: "-10000.00",
          expires_at: "2026-05-14T20:31:00Z",
          status: "ACTIVE",
        }),
        makeQuote({
          quote_id: "q_expired",
          reserved_delta_usd: "-5000.00",
          expires_at: "2026-05-14T20:29:00Z",
          status: "ACTIVE",
        }),
        makeQuote({
          quote_id: "q_accepted",
          reserved_delta_usd: "-7000.00",
          status: "ACCEPTED",
        }),
      ];

      expect(sumActiveReservedInventory(quotes, now)).toBe("-10000.00");
    });

    it("returns 0.00 when there are no active reservations", () => {
      expect(sumActiveReservedInventory([], now)).toBe("0.00");
    });
  });

  describe("computeEffectiveInventory", () => {
    it("equals filled inventory when there are no active reservations", () => {
      expect(
        computeEffectiveInventory("-1000000.00", [], now),
      ).toBe("-1000000.00");
    });

    it("adds active unexpired reservations to filled inventory", () => {
      const quotes = [
        makeQuote({
          reserved_delta_usd: "-10000.00",
          expires_at: "2026-05-14T20:31:00Z",
        }),
      ];

      expect(
        computeEffectiveInventory("-1000000.00", quotes, now),
      ).toBe("-1010000.00");
    });

    it("ignores expired quotes so they no longer count toward risk", () => {
      const quotes = [
        makeQuote({
          reserved_delta_usd: "-10000.00",
          expires_at: "2026-05-14T20:29:00Z",
        }),
      ];

      expect(
        computeEffectiveInventory("-1000000.00", quotes, now),
      ).toBe("-1000000.00");
    });

    it("sums multiple active reservations of both signs", () => {
      const quotes = [
        makeQuote({
          quote_id: "q_buy",
          side: "BUY",
          reserved_delta_usd: "-10000.00",
        }),
        makeQuote({
          quote_id: "q_sell",
          side: "SELL",
          reserved_delta_usd: "4000.00",
        }),
      ];

      // -1_000_000 + (-10_000) + 4_000 = -1_006_000
      expect(
        computeEffectiveInventory("-1000000.00", quotes, now),
      ).toBe("-1006000.00");
    });
  });
});
