import type { InitialInventoryMap } from "../config/types";
import type {
  IdempotencyKey,
  Money,
  Quote,
  QuoteId,
  Symbol,
  UserId,
} from "../domain";
import { encodeIdempotencyLookupKey } from "./idempotencyKey";
import type { InMemoryStore } from "./types";

/**
 * In-memory implementation of {@link InMemoryStore}:
 * quotes, per-symbol quote index, filled inventory, and idempotency map.
 */
export class MemoryStore implements InMemoryStore {
  private readonly quotes = new Map<QuoteId, Quote>();
  private readonly quotesBySymbol = new Map<Symbol, Set<QuoteId>>();
  private readonly filledInventory = new Map<Symbol, Money>();
  private readonly idempotency = new Map<string, QuoteId>();

  /**
   * @param initialInventory - Starting filled inventory per symbol
   *   (from config `INITIAL_INVENTORY_USD`).
   */
  constructor(initialInventory: InitialInventoryMap = {}) {
    for (const [symbol, amount] of Object.entries(initialInventory)) {
      this.filledInventory.set(symbol, amount);
    }
  }

  /** Look up a quote by id. */
  getQuote(quoteId: QuoteId): Quote | undefined {
    return this.quotes.get(quoteId);
  }

  /** Insert or overwrite a quote and index it under its symbol. */
  saveQuote(quote: Quote): void {
    this.quotes.set(quote.quote_id, quote);
    let set = this.quotesBySymbol.get(quote.symbol);
    if (!set) {
      set = new Set();
      this.quotesBySymbol.set(quote.symbol, set);
    }
    set.add(quote.quote_id);
  }

  /** All quotes for a symbol (caller filters active/unexpired). */
  listQuotesBySymbol(symbol: Symbol): Quote[] {
    const ids = this.quotesBySymbol.get(symbol);
    if (!ids) {
      return [];
    }
    const quotes: Quote[] = [];
    for (const id of ids) {
      const quote = this.quotes.get(id);
      if (quote) {
        quotes.push(quote);
      }
    }
    return quotes;
  }

  /** Realized (filled) inventory for a symbol, if set. */
  getFilledInventory(symbol: Symbol): Money | undefined {
    return this.filledInventory.get(symbol);
  }

  /** Replace realized inventory for a symbol. */
  setFilledInventory(symbol: Symbol, filledInventoryUsd: Money): void {
    this.filledInventory.set(symbol, filledInventoryUsd);
  }

  /** Resolve quote id for `(user, symbol, idempotency_key)`, if any. */
  getQuoteId(
    userId: UserId,
    symbol: Symbol,
    idempotencyKey: IdempotencyKey,
  ): QuoteId | undefined {
    return this.idempotency.get(
      encodeIdempotencyLookupKey(userId, symbol, idempotencyKey),
    );
  }

  /** Bind `(user, symbol, idempotency_key)` → `quoteId`. */
  setQuoteId(
    userId: UserId,
    symbol: Symbol,
    idempotencyKey: IdempotencyKey,
    quoteId: QuoteId,
  ): void {
    this.idempotency.set(
      encodeIdempotencyLookupKey(userId, symbol, idempotencyKey),
      quoteId,
    );
  }
}
