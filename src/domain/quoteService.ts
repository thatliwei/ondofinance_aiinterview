import type { AppConfig, SymbolConfig } from "../config/types";
import type { CreateQuoteRequest } from "../api/types";
import type { InMemoryStore } from "../storage/types";
import { QuoteServiceError } from "./errors";
import {
  computeEffectiveInventory,
  isActiveUnexpiredReservation,
  sumActiveReservedInventory,
} from "./inventory";
import {
  abs,
  add,
  compareAbs,
  formatMoney,
  multiply,
  negate,
  roundToCents,
  toDecimal,
} from "./money";
import { KeyedAsyncMutex } from "./mutex";
import { computeQuotePrices, priceForSide } from "./pricing";
import type { QuoteId, Side, Symbol } from "./primitives";
import type { Quote } from "./quote";
import type { RiskState } from "./risk";

/** Clock injection for deterministic expiry tests. */
export type Clock = () => Date;

/** Quote id factory (defaults to `q_<uuid>`). */
export type IdGenerator = () => QuoteId;

const DEFAULT_ID_GENERATOR: IdGenerator = () => `q_${crypto.randomUUID()}`;

/** Dependencies for {@link QuoteService}. */
export type QuoteServiceOptions = {
  config: AppConfig;
  store: InMemoryStore;
  now?: Clock;
  newQuoteId?: IdGenerator;
};

/**
 * Core firm-quote engine: create (with reservation), accept (fill), and
 * inspect risk. Per-symbol locks serialize inventory mutations.
 */
export class QuoteService {
  private readonly config: AppConfig;
  private readonly store: InMemoryStore;
  private readonly now: Clock;
  private readonly newQuoteId: IdGenerator;
  private readonly locks = new KeyedAsyncMutex();

  constructor(options: QuoteServiceOptions) {
    this.config = options.config;
    this.store = options.store;
    this.now = options.now ?? (() => new Date());
    this.newQuoteId = options.newQuoteId ?? DEFAULT_ID_GENERATOR;
  }

  /**
   * Create a firm quote (or return an existing idempotent one).
   * Idempotency is scoped by `(user_id, symbol, idempotency_key)`.
   * Expired keys may mint a new quote; mismatched side/qty conflicts.
   * All resolve/expire/mint work runs under the per-symbol lock.
   */
  async createQuote(request: CreateQuoteRequest): Promise<Quote> {
    this.validateCreateRequest(request);
    return this.locks.run(request.symbol, () =>
      this.createQuoteLocked(request),
    );
  }

  /**
   * Accept an active unexpired quote: move reservation into filled inventory.
   * Re-accepting an already ACCEPTED quote is idempotent.
   * Status/inventory mutations run under the per-symbol lock.
   */
  async acceptQuote(quoteId: QuoteId): Promise<Quote> {
    const quote = this.store.getQuote(quoteId);
    if (!quote) {
      throw new QuoteServiceError(
        "UNKNOWN_QUOTE",
        `Unknown quote id: ${quoteId}`,
      );
    }

    return this.locks.run(quote.symbol, () => this.acceptQuoteLocked(quoteId));
  }

  /** Snapshot filled / reserved / effective inventory for a symbol. */
  getRiskState(symbol: Symbol): RiskState {
    const symbolConfig = this.requireSymbolConfig(symbol);
    const now = this.now();
    const quotes = this.store.listQuotesBySymbol(symbol);
    const filled = this.store.getFilledInventory(symbol) ?? "0.00";
    const activeReserved = sumActiveReservedInventory(quotes, now);
    const effective = computeEffectiveInventory(filled, quotes, now);

    return {
      symbol,
      filled_inventory_usd: formatMoney(filled),
      active_reserved_inventory_usd: activeReserved,
      effective_inventory_usd: effective,
      inventory_limit_usd: symbolConfig.inventory_limit_usd,
    };
  }

  /**
   * Create path under the symbol lock: re-check idempotency, enforce limits,
   * price from inventory-before, persist quote + index.
   */
  private createQuoteLocked(request: CreateQuoteRequest): Quote {
    const existingId = this.store.getQuoteId(
      request.user_id,
      request.symbol,
      request.idempotency_key,
    );
    if (existingId) {
      const existing = this.store.getQuote(existingId);
      if (existing) {
        const resolved = this.resolveIdempotentQuote(
          existing,
          request,
          this.now(),
        );
        if (resolved) {
          return resolved;
        }
      }
    }

    const symbolConfig = this.requireSymbolConfig(request.symbol);
    const now = this.now();
    const quotes = this.store.listQuotesBySymbol(request.symbol);
    const filled = this.store.getFilledInventory(request.symbol) ?? "0.00";
    const inventoryBefore = computeEffectiveInventory(filled, quotes, now);

    // Risk uses reference price, rounded to cents (reject dust → 0.00).
    const riskNotional = roundToCents(
      multiply(request.quantity, symbolConfig.reference_price),
    );
    if (riskNotional.isZero()) {
      throw new QuoteServiceError(
        "VALIDATION_ERROR",
        "Order notional rounds to zero; increase quantity",
      );
    }
    this.assertMaxOrderNotional(riskNotional, symbolConfig);

    const reservedDelta = this.reservationDelta(request.side, riskNotional);
    const inventoryAfter = add(inventoryBefore, reservedDelta);
    if (compareAbs(inventoryAfter, symbolConfig.inventory_limit_usd) > 0) {
      throw new QuoteServiceError(
        "INVENTORY_LIMIT_EXCEEDED",
        `Quote would push absolute effective inventory above ${symbolConfig.inventory_limit_usd}`,
      );
    }

    const prices = computeQuotePrices(symbolConfig, inventoryBefore);
    const price = priceForSide(prices, request.side);
    const expiresAt = new Date(
      now.getTime() + this.config.quote_ttl_seconds * 1000,
    );

    const quote: Quote = {
      quote_id: this.newQuoteId(),
      user_id: request.user_id,
      idempotency_key: request.idempotency_key,
      symbol: request.symbol,
      side: request.side,
      quantity: request.quantity,
      price,
      expires_at: expiresAt.toISOString().replace(/\.\d{3}Z$/, "Z"),
      inventory_before_usd: formatMoney(inventoryBefore),
      reserved_delta_usd: formatMoney(reservedDelta),
      status: "ACTIVE",
    };

    this.store.saveQuote(quote);
    this.store.setQuoteId(
      request.user_id,
      request.symbol,
      request.idempotency_key,
      quote.quote_id,
    );
    return quote;
  }

  /** Accept path under the symbol lock. */
  private acceptQuoteLocked(quoteId: QuoteId): Quote {
    const quote = this.store.getQuote(quoteId);
    if (!quote) {
      throw new QuoteServiceError(
        "UNKNOWN_QUOTE",
        `Unknown quote id: ${quoteId}`,
      );
    }

    if (quote.status === "ACCEPTED") {
      return quote;
    }

    const now = this.now();
    if (
      quote.status === "EXPIRED" ||
      !isActiveUnexpiredReservation(quote, now)
    ) {
      this.markExpiredIfNeeded(quote);
      throw new QuoteServiceError(
        "QUOTE_EXPIRED",
        `Quote ${quoteId} cannot be accepted because it is expired`,
      );
    }

    const accepted: Quote = { ...quote, status: "ACCEPTED" };
    // Persist ACCEPTED before updating filled inventory so unlocked risk
    // snapshots never double-count reservation + fill.
    this.store.saveQuote(accepted);

    const filled = this.store.getFilledInventory(quote.symbol) ?? "0.00";
    this.store.setFilledInventory(
      quote.symbol,
      formatMoney(add(filled, quote.reserved_delta_usd)),
    );
    return accepted;
  }

  /**
   * Return an existing idempotent quote if still usable and payload matches.
   * Expired quotes are marked EXPIRED and return `null` so a new quote can mint.
   */
  private resolveIdempotentQuote(
    existing: Quote,
    request: CreateQuoteRequest,
    now: Date,
  ): Quote | null {
    if (existing.status === "ACCEPTED") {
      this.assertIdempotentPayloadMatches(existing, request);
      return existing;
    }
    if (isActiveUnexpiredReservation(existing, now)) {
      this.assertIdempotentPayloadMatches(existing, request);
      return existing;
    }
    this.markExpiredIfNeeded(existing);
    return null;
  }

  /** Reject when the same idempotency key is reused with different side/qty. */
  private assertIdempotentPayloadMatches(
    existing: Quote,
    request: CreateQuoteRequest,
  ): void {
    const requestQuantity = String(request.quantity);
    if (
      existing.side !== request.side ||
      existing.quantity !== requestQuantity
    ) {
      throw new QuoteServiceError(
        "IDEMPOTENCY_CONFLICT",
        "Idempotency key was reused with a different request payload",
      );
    }
  }

  /** Persist `EXPIRED` when an ACTIVE quote is past TTL. */
  private markExpiredIfNeeded(quote: Quote): void {
    if (quote.status === "ACTIVE") {
      this.store.saveQuote({ ...quote, status: "EXPIRED" });
    }
  }

  /** Validate symbol, side, quantity, and required identity fields. */
  private validateCreateRequest(request: CreateQuoteRequest): void {
    this.requireSymbolConfig(request.symbol);

    if (request.side !== "BUY" && request.side !== "SELL") {
      throw new QuoteServiceError(
        "VALIDATION_ERROR",
        `Invalid side: ${String(request.side)}`,
      );
    }

    let quantity;
    try {
      quantity = toDecimal(request.quantity);
    } catch {
      throw new QuoteServiceError(
        "VALIDATION_ERROR",
        `Invalid quantity: ${request.quantity}`,
      );
    }

    if (!quantity.isFinite() || quantity.lte(0)) {
      throw new QuoteServiceError(
        "VALIDATION_ERROR",
        `Quantity must be positive: ${request.quantity}`,
      );
    }

    if (!request.user_id) {
      throw new QuoteServiceError("VALIDATION_ERROR", "user_id is required");
    }
    if (!request.idempotency_key) {
      throw new QuoteServiceError(
        "VALIDATION_ERROR",
        "idempotency_key is required",
      );
    }
  }

  /** Look up symbol config or throw VALIDATION_ERROR. */
  private requireSymbolConfig(symbol: Symbol): SymbolConfig {
    const config = this.config.symbol_config[symbol];
    if (!config) {
      throw new QuoteServiceError(
        "VALIDATION_ERROR",
        `Unknown symbol: ${symbol}`,
      );
    }
    return config;
  }

  /** Enforce per-symbol max order notional (reference-price based). */
  private assertMaxOrderNotional(
    riskNotional: ReturnType<typeof multiply>,
    symbolConfig: SymbolConfig,
  ): void {
    if (compareAbs(riskNotional, symbolConfig.max_order_notional_usd) > 0) {
      throw new QuoteServiceError(
        "VALIDATION_ERROR",
        `Order notional ${formatMoney(riskNotional)} exceeds max ${symbolConfig.max_order_notional_usd}`,
      );
    }
  }

  /**
   * Signed reservation notional: BUY → negative (platform more short),
   * SELL → positive (platform more long).
   */
  private reservationDelta(
    side: Side,
    riskNotional: ReturnType<typeof multiply>,
  ): ReturnType<typeof multiply> {
    return side === "BUY" ? negate(abs(riskNotional)) : abs(riskNotional);
  }
}
