import type {
  IdempotencyKey,
  Money,
  Quantity,
  QuoteId,
  QuoteStatus,
  Side,
  Symbol,
  UserId,
} from "./primitives";

/** Firm quote: reserves risk capacity until accept or expiry. */
export type Quote = {
  quote_id: QuoteId;
  user_id: UserId;
  idempotency_key: IdempotencyKey;
  symbol: Symbol;
  side: Side;
  quantity: Quantity;
  /** Rounded quote price in USD (cents). */
  price: Money;
  /** ISO-8601 UTC expiry timestamp. */
  expires_at: string;
  /** Effective inventory (USD) used when the quote was priced. */
  inventory_before_usd: Money;
  /**
   * Signed reservation notional (USD).
   * BUY (user) → negative (platform more short).
   * SELL (user) → positive (platform more long).
   */
  reserved_delta_usd: Money;
  status: QuoteStatus;
};
