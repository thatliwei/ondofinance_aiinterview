import { describe, expect, it } from "vitest";
import { parseCreateQuoteRequest } from "../src/api";
import { QuoteServiceError } from "../src/domain";

describe("parseCreateQuoteRequest", () => {
  it("accepts a valid request body", () => {
    expect(
      parseCreateQuoteRequest({
        user_id: "user-1",
        idempotency_key: "abc-123",
        symbol: "ACME",
        side: "BUY",
        quantity: "100",
      }),
    ).toEqual({
      user_id: "user-1",
      idempotency_key: "abc-123",
      symbol: "ACME",
      side: "BUY",
      quantity: "100",
    });
  });

  it("rejects non-objects, missing fields, numeric quantity, and bad side", () => {
    const invalidBodies = [
      null,
      [],
      "x",
      {
        user_id: "user-1",
        idempotency_key: "abc",
        symbol: "ACME",
        side: "BUY",
        quantity: 100,
      },
      {
        user_id: "",
        idempotency_key: "abc",
        symbol: "ACME",
        side: "BUY",
        quantity: "100",
      },
      {
        user_id: "user-1",
        idempotency_key: "abc",
        symbol: "ACME",
        side: "HOLD",
        quantity: "100",
      },
    ];

    for (const body of invalidBodies) {
      expect(() => parseCreateQuoteRequest(body)).toThrow(QuoteServiceError);
      try {
        parseCreateQuoteRequest(body);
      } catch (error) {
        expect(error).toMatchObject({ code: "VALIDATION_ERROR" });
      }
    }
  });
});
