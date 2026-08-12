import { describe, expect, it } from "vitest";
import type { Quote } from "../src/domain";
import {
  encodeIdempotencyLookupKey,
  type InMemoryStore,
} from "../src/storage";

/** Minimal stub that satisfies InMemoryStore for contract checks. */
function createContractStub(): InMemoryStore {
  const quotes = new Map<string, Quote>();
  const filled = new Map<string, string>();
  const idempotency = new Map<string, string>();

  return {
    getQuote(quoteId) {
      return quotes.get(quoteId);
    },
    saveQuote(quote) {
      quotes.set(quote.quote_id, quote);
    },
    listQuotesBySymbol(symbol) {
      return [...quotes.values()].filter((q) => q.symbol === symbol);
    },
    getFilledInventory(symbol) {
      return filled.get(symbol);
    },
    setFilledInventory(symbol, filledInventoryUsd) {
      filled.set(symbol, filledInventoryUsd);
    },
    getQuoteId(userId, symbol, key) {
      return idempotency.get(encodeIdempotencyLookupKey(userId, symbol, key));
    },
    setQuoteId(userId, symbol, key, quoteId) {
      idempotency.set(encodeIdempotencyLookupKey(userId, symbol, key), quoteId);
    },
  };
}

const sampleQuote: Quote = {
  quote_id: "q_1",
  user_id: "user-1",
  idempotency_key: "abc-123",
  symbol: "ACME",
  side: "BUY",
  quantity: "100",
  price: "100.12",
  expires_at: "2026-05-14T20:31:00Z",
  inventory_before_usd: "-1000000.00",
  reserved_delta_usd: "-10000.00",
  status: "ACTIVE",
};

describe("src/storage InMemoryStore contract", () => {
  it("stores and retrieves quotes by id", () => {
    const store = createContractStub();
    store.saveQuote(sampleQuote);
    expect(store.getQuote("q_1")).toEqual(sampleQuote);
    expect(store.getQuote("missing")).toBeUndefined();
  });

  it("lists quotes by symbol", () => {
    const store = createContractStub();
    store.saveQuote(sampleQuote);
    store.saveQuote({ ...sampleQuote, quote_id: "q_2", symbol: "ZEUS" });

    expect(store.listQuotesBySymbol("ACME")).toHaveLength(1);
    expect(store.listQuotesBySymbol("ACME")[0]?.quote_id).toBe("q_1");
    expect(store.listQuotesBySymbol("ZEUS")).toHaveLength(1);
  });

  it("stores and retrieves filled inventory per symbol", () => {
    const store = createContractStub();
    expect(store.getFilledInventory("ACME")).toBeUndefined();

    store.setFilledInventory("ACME", "-1000000.00");
    expect(store.getFilledInventory("ACME")).toBe("-1000000.00");
  });

  it("indexes quote ids by user_id + symbol + idempotency_key", () => {
    const store = createContractStub();
    expect(store.getQuoteId("user-1", "ACME", "abc-123")).toBeUndefined();

    store.setQuoteId("user-1", "ACME", "abc-123", "q_1");
    expect(store.getQuoteId("user-1", "ACME", "abc-123")).toBe("q_1");
    expect(store.getQuoteId("user-1", "ZEUS", "abc-123")).toBeUndefined();
    expect(store.getQuoteId("user-1", "ACME", "other")).toBeUndefined();
    expect(store.getQuoteId("user-2", "ACME", "abc-123")).toBeUndefined();

    store.setQuoteId("user-1", "ZEUS", "abc-123", "q_2");
    expect(store.getQuoteId("user-1", "ACME", "abc-123")).toBe("q_1");
    expect(store.getQuoteId("user-1", "ZEUS", "abc-123")).toBe("q_2");
  });
});
