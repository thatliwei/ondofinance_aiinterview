import type { ErrorCode } from "../api/types";

/** Domain/service failure with a machine-readable API error code. */
export class QuoteServiceError extends Error {
  readonly code: ErrorCode;

  constructor(code: ErrorCode, message: string) {
    super(message);
    this.name = "QuoteServiceError";
    this.code = code;
  }
}

/** Type guard for {@link QuoteServiceError}. */
export function isQuoteServiceError(
  error: unknown,
): error is QuoteServiceError {
  return error instanceof QuoteServiceError;
}
