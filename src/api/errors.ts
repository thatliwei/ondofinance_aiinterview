import type { Context } from "hono";
import type { ErrorCode, ErrorResponse } from "./types";
import { isQuoteServiceError } from "../domain";

/** HTTP status code for each machine-readable error code. */
const STATUS_BY_CODE: Record<ErrorCode, number> = {
  VALIDATION_ERROR: 400,
  UNKNOWN_QUOTE: 404,
  QUOTE_EXPIRED: 409,
  INVENTORY_LIMIT_EXCEEDED: 409,
  IDEMPOTENCY_CONFLICT: 409,
  INTERNAL_ERROR: 500,
};

/** Build the standard `{ error: { code, message } }` payload. */
export function toErrorResponse(
  code: ErrorCode,
  message: string,
): ErrorResponse {
  return { error: { code, message } };
}

/** Map an {@link ErrorCode} to its HTTP status. */
export function httpStatusForErrorCode(code: ErrorCode): number {
  return STATUS_BY_CODE[code];
}

/**
 * Map thrown errors to JSON HTTP responses.
 * Known {@link QuoteServiceError}s use their code; everything else is 500 INTERNAL_ERROR.
 */
export function handleRouteError(error: unknown, c: Context) {
  if (isQuoteServiceError(error)) {
    return c.json(
      toErrorResponse(error.code, error.message),
      httpStatusForErrorCode(error.code) as 400 | 404 | 409 | 500,
    );
  }

  console.error(error);
  return c.json(
    toErrorResponse("INTERNAL_ERROR", "Internal server error"),
    500,
  );
}
