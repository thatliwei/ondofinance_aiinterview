import type {
  IdempotencyKey,
  Money,
  Quantity,
  QuoteId,
  QuoteStatus,
  RiskState,
  Side,
  Symbol,
  UserId,
} from "../domain";

/** POST /quotes request body. */
export type CreateQuoteRequest = {
  user_id: UserId;
  idempotency_key: IdempotencyKey;
  symbol: Symbol;
  side: Side;
  quantity: Quantity;
};

/**
 * Quote fields returned by the API (create / accept).
 * Omits internal idempotency storage fields from the domain Quote.
 */
export type QuoteResponse = {
  quote_id: QuoteId;
  symbol: Symbol;
  side: Side;
  quantity: Quantity;
  price: Money;
  expires_at: string;
  inventory_before_usd: Money;
  reserved_delta_usd: Money;
  status: QuoteStatus;
};

/** POST /quotes success body. */
export type CreateQuoteResponse = QuoteResponse;

/** POST /quotes/{quote_id}/accept success body. */
export type AcceptQuoteResponse = QuoteResponse;

/** GET /risk/{symbol} success body. */
export type RiskStateResponse = RiskState;

/** Machine-readable API error codes. */
export type ErrorCode =
  | "VALIDATION_ERROR"
  | "UNKNOWN_QUOTE"
  | "QUOTE_EXPIRED"
  | "INVENTORY_LIMIT_EXCEEDED"
  | "IDEMPOTENCY_CONFLICT"
  | "INTERNAL_ERROR";

/** Clear error payload for failed API calls. */
export type ErrorResponse = {
  error: {
    code: ErrorCode;
    message: string;
  };
};
