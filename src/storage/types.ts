import type {
  IdempotencyKey,
  Money,
  Quote,
  QuoteId,
  Symbol,
  UserId,
} from "../domain";

/** Persist and look up firm quotes by id and symbol. */
export type QuoteStore = {
  /** Fetch a quote by id, if present. */
  getQuote(quoteId: QuoteId): Quote | undefined;
  /** Insert or update a quote record. */
  saveQuote(quote: Quote): void;
  /** All quotes for a symbol (caller filters active/unexpired). */
  listQuotesBySymbol(symbol: Symbol): Quote[];
};

/** Per-symbol filled (realized) inventory in USD notional. */
export type InventoryStore = {
  /** Current filled inventory, if initialized. */
  getFilledInventory(symbol: Symbol): Money | undefined;
  /** Set filled inventory after accepts. */
  setFilledInventory(symbol: Symbol, filledInventoryUsd: Money): void;
};

/**
 * Maps (user_id, symbol, idempotency_key) → quote_id so create is idempotent
 * per symbol and does not double-reserve on that symbol.
 * Same key on different symbols are independent quotes.
 */
export type IdempotencyIndex = {
  /** Look up an existing quote id for the idempotency triple. */
  getQuoteId(
    userId: UserId,
    symbol: Symbol,
    idempotencyKey: IdempotencyKey,
  ): QuoteId | undefined;
  /** Bind the idempotency triple to a quote id. */
  setQuoteId(
    userId: UserId,
    symbol: Symbol,
    idempotencyKey: IdempotencyKey,
    quoteId: QuoteId,
  ): void;
};

/** Combined in-memory persistence surface for the quote service. */
export type InMemoryStore = QuoteStore & InventoryStore & IdempotencyIndex;
