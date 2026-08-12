import { describe, expect, it } from "vitest";
import {
  toQuoteResponse,
  toRiskStateResponse,
  type CreateQuoteRequest,
  type ErrorResponse,
  type QuoteResponse,
  type RiskStateResponse,
} from "../src/api";
import type { Quote, RiskState } from "../src/domain";

const CREATE_QUOTE_REQUEST_FIELDS = [
  "user_id",
  "idempotency_key",
  "symbol",
  "side",
  "quantity",
] as const;

const QUOTE_RESPONSE_FIELDS = [
  "quote_id",
  "symbol",
  "side",
  "quantity",
  "price",
  "expires_at",
  "inventory_before_usd",
  "reserved_delta_usd",
  "status",
] as const;

const sampleQuote: Quote = {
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

const sampleRisk: RiskState = {
  symbol: "ACME",
  filled_inventory_usd: "-1010000.00",
  active_reserved_inventory_usd: "0.00",
  effective_inventory_usd: "-1010000.00",
  inventory_limit_usd: "2000000.00",
};

describe("src/api DTOs", () => {
  describe("CreateQuoteRequest", () => {
    it("matches the README create-quote request shape", () => {
      const request: CreateQuoteRequest = {
        user_id: "user-1",
        idempotency_key: "abc-123",
        symbol: "ACME",
        side: "BUY",
        quantity: "100",
      };

      expect(Object.keys(request).sort()).toEqual(
        [...CREATE_QUOTE_REQUEST_FIELDS].sort(),
      );
    });
  });

  describe("QuoteResponse", () => {
    it("matches the README create-quote response shape", () => {
      const response: QuoteResponse = {
        quote_id: "q_...",
        symbol: "ACME",
        side: "BUY",
        quantity: "100",
        price: "100.12",
        expires_at: "2026-05-14T20:31:00Z",
        inventory_before_usd: "-1000000.00",
        reserved_delta_usd: "-10000.00",
        status: "ACTIVE",
      };

      expect(Object.keys(response).sort()).toEqual(
        [...QUOTE_RESPONSE_FIELDS].sort(),
      );
      expect(response).not.toHaveProperty("user_id");
      expect(response).not.toHaveProperty("idempotency_key");
    });
  });

  describe("RiskStateResponse", () => {
    it("matches the README risk inspect response shape", () => {
      const response: RiskStateResponse = { ...sampleRisk };
      expect(response).toEqual(sampleRisk);
    });
  });

  describe("ErrorResponse", () => {
    it("carries a code and message for known failure modes", () => {
      const errors: ErrorResponse[] = [
        {
          error: {
            code: "VALIDATION_ERROR",
            message: "Invalid quantity",
          },
        },
        {
          error: {
            code: "UNKNOWN_QUOTE",
            message: "Quote not found",
          },
        },
        {
          error: {
            code: "QUOTE_EXPIRED",
            message: "Quote has expired",
          },
        },
        {
          error: {
            code: "INVENTORY_LIMIT_EXCEEDED",
            message: "Inventory limit would be exceeded",
          },
        },
        {
          error: {
            code: "IDEMPOTENCY_CONFLICT",
            message: "Idempotency key was reused with a different request payload",
          },
        },
        {
          error: {
            code: "INTERNAL_ERROR",
            message: "Internal server error",
          },
        },
      ];
      for (const body of errors) {
        expect(body.error.code).toBeTruthy();
        expect(body.error.message).toBeTruthy();
      }
    });
  });

  describe("mappers", () => {
    it("toQuoteResponse omits user_id and idempotency_key", () => {
      const response = toQuoteResponse(sampleQuote);

      expect(response).toEqual({
        quote_id: "q_abc",
        symbol: "ACME",
        side: "BUY",
        quantity: "100",
        price: "100.12",
        expires_at: "2026-05-14T20:31:00Z",
        inventory_before_usd: "-1000000.00",
        reserved_delta_usd: "-10000.00",
        status: "ACTIVE",
      });
      expect(response).not.toHaveProperty("user_id");
      expect(response).not.toHaveProperty("idempotency_key");
    });

    it("toRiskStateResponse preserves risk fields", () => {
      expect(toRiskStateResponse(sampleRisk)).toEqual(sampleRisk);
    });
  });
});
