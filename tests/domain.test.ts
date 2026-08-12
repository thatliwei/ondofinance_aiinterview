import { describe, expect, it } from "vitest";
import type { Quote, RiskState, Side, QuoteStatus } from "../src/domain";

const REQUIRED_QUOTE_FIELDS = [
  "quote_id",
  "user_id",
  "idempotency_key",
  "symbol",
  "side",
  "quantity",
  "price",
  "expires_at",
  "inventory_before_usd",
  "reserved_delta_usd",
  "status",
] as const;

const REQUIRED_RISK_STATE_FIELDS = [
  "symbol",
  "filled_inventory_usd",
  "active_reserved_inventory_usd",
  "effective_inventory_usd",
  "inventory_limit_usd",
] as const;

const MONEY_PATTERN = /^-?\d+(\.\d{1,2})?$/;
const QUANTITY_PATTERN = /^\d+(\.\d+)?$/;

describe("src/domain entities", () => {
  describe("Quote", () => {
    it("matches the README create-quote response shape (plus idempotency fields)", () => {
      const quote: Quote = {
        quote_id: "q_abc",
        user_id: "user-1",
        idempotency_key: "abc-123",
        symbol: "ACME",
        side: "BUY",
        quantity: "100",
        price: "100.12",
        expires_at: "2026-05-14T20:31:00Z",
        inventory_before_usd: "-1000000.00",
        reserved_delta_usd: "-10000.00",
        status: "ACTIVE",
      };

      expect(Object.keys(quote).sort()).toEqual(
        [...REQUIRED_QUOTE_FIELDS].sort(),
      );
    });

    it("allows BUY and SELL sides and known statuses", () => {
      const sides: Side[] = ["BUY", "SELL"];
      const statuses: QuoteStatus[] = ["ACTIVE", "ACCEPTED", "EXPIRED"];

      expect(sides).toHaveLength(2);
      expect(statuses).toHaveLength(3);
    });

    it("BUY sample uses negative reserved_delta_usd", () => {
      const buy: Quote = {
        quote_id: "q_buy",
        user_id: "user-1",
        idempotency_key: "buy-1",
        symbol: "ACME",
        side: "BUY",
        quantity: "100",
        price: "100.12",
        expires_at: "2026-05-14T20:31:00Z",
        inventory_before_usd: "-1000000.00",
        reserved_delta_usd: "-10000.00",
        status: "ACTIVE",
      };

      expect(Number(buy.reserved_delta_usd)).toBeLessThan(0);
    });

    it("SELL sample uses positive reserved_delta_usd", () => {
      const sell: Quote = {
        quote_id: "q_sell",
        user_id: "user-1",
        idempotency_key: "sell-1",
        symbol: "ACME",
        side: "SELL",
        quantity: "100",
        price: "100.00",
        expires_at: "2026-05-14T20:31:00Z",
        inventory_before_usd: "-1000000.00",
        reserved_delta_usd: "10000.00",
        status: "ACTIVE",
      };

      expect(Number(sell.reserved_delta_usd)).toBeGreaterThan(0);
    });

    it("money and quantity fields match expected string formats", () => {
      const quote: Quote = {
        quote_id: "q_abc",
        user_id: "user-1",
        idempotency_key: "abc-123",
        symbol: "ACME",
        side: "BUY",
        quantity: "100",
        price: "100.12",
        expires_at: "2026-05-14T20:31:00Z",
        inventory_before_usd: "-1000000.00",
        reserved_delta_usd: "-10000.00",
        status: "ACTIVE",
      };

      expect(quote.price).toMatch(MONEY_PATTERN);
      expect(quote.inventory_before_usd).toMatch(MONEY_PATTERN);
      expect(quote.reserved_delta_usd).toMatch(MONEY_PATTERN);
      expect(quote.quantity).toMatch(QUANTITY_PATTERN);
      expect(Number.isNaN(Date.parse(quote.expires_at))).toBe(false);
    });
  });

  describe("RiskState", () => {
    it("matches the README risk inspect response shape", () => {
      const risk: RiskState = {
        symbol: "ACME",
        filled_inventory_usd: "-1010000.00",
        active_reserved_inventory_usd: "0.00",
        effective_inventory_usd: "-1010000.00",
        inventory_limit_usd: "2000000.00",
      };

      expect(Object.keys(risk).sort()).toEqual(
        [...REQUIRED_RISK_STATE_FIELDS].sort(),
      );
    });

    it("money fields match decimal pattern and limit is positive", () => {
      const risk: RiskState = {
        symbol: "ACME",
        filled_inventory_usd: "-1010000.00",
        active_reserved_inventory_usd: "5000.00",
        effective_inventory_usd: "-1005000.00",
        inventory_limit_usd: "2000000.00",
      };

      expect(risk.filled_inventory_usd).toMatch(MONEY_PATTERN);
      expect(risk.active_reserved_inventory_usd).toMatch(MONEY_PATTERN);
      expect(risk.effective_inventory_usd).toMatch(MONEY_PATTERN);
      expect(risk.inventory_limit_usd).toMatch(MONEY_PATTERN);
      expect(Number(risk.inventory_limit_usd)).toBeGreaterThan(0);
    });

    it("effective inventory equals filled + active reserved on a sample", () => {
      const risk: RiskState = {
        symbol: "ACME",
        filled_inventory_usd: "-1010000.00",
        active_reserved_inventory_usd: "5000.00",
        effective_inventory_usd: "-1005000.00",
        inventory_limit_usd: "2000000.00",
      };

      const computed =
        Number(risk.filled_inventory_usd) +
        Number(risk.active_reserved_inventory_usd);

      expect(computed).toBe(Number(risk.effective_inventory_usd));
    });
  });
});
