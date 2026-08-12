import { QuoteServiceError } from "../domain";
import type { CreateQuoteRequest } from "./types";

/** Require a non-empty string field or throw VALIDATION_ERROR. */
function requireNonEmptyString(value: unknown, field: string): string {
  if (typeof value !== "string" || value.trim().length === 0) {
    throw new QuoteServiceError(
      "VALIDATION_ERROR",
      `${field} must be a non-empty string`,
    );
  }
  return value;
}

/**
 * Validate and normalize POST `/quotes` JSON into a {@link CreateQuoteRequest}.
 * Rejects non-objects, missing/blank fields, numeric quantity, and invalid side.
 */
export function parseCreateQuoteRequest(body: unknown): CreateQuoteRequest {
  if (body === null || typeof body !== "object" || Array.isArray(body)) {
    throw new QuoteServiceError(
      "VALIDATION_ERROR",
      "Request body must be a JSON object",
    );
  }

  const record = body as Record<string, unknown>;
  const side = requireNonEmptyString(record.side, "side");
  if (side !== "BUY" && side !== "SELL") {
    throw new QuoteServiceError(
      "VALIDATION_ERROR",
      `Invalid side: ${side}`,
    );
  }

  return {
    user_id: requireNonEmptyString(record.user_id, "user_id"),
    idempotency_key: requireNonEmptyString(
      record.idempotency_key,
      "idempotency_key",
    ),
    symbol: requireNonEmptyString(record.symbol, "symbol"),
    side,
    quantity: requireNonEmptyString(record.quantity, "quantity"),
  };
}
