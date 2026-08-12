import type { Money } from "../config/types";

/** Trading side from the user's perspective. */
export type Side = "BUY" | "SELL";

/**
 * Lifecycle status of a firm quote.
 * EXPIRED may be stored or derived from expires_at at read time.
 */
export type QuoteStatus = "ACTIVE" | "ACCEPTED" | "EXPIRED";

/** Share/asset quantity as a decimal string, e.g. "100". */
export type Quantity = string;

/** Opaque user identifier. */
export type UserId = string;

/** Client-supplied key for idempotent quote creation. */
export type IdempotencyKey = string;

/** Server-generated quote identifier, e.g. "q_...". */
export type QuoteId = string;

/** Symbol code, e.g. "ACME". Validated against config at the service boundary. */
export type Symbol = string;

export type { Money };
