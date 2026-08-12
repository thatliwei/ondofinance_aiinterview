import { describe, expect, it } from "vitest";
import { MemoryStore, encodeIdempotencyLookupKey } from "../src/storage";

describe("MemoryStore idempotency index (symbol-scoped)", () => {
  it("scopes idempotency keys by symbol so ACME and ZEUS do not collide", () => {
    const store = new MemoryStore();

    store.setQuoteId("user-1", "ACME", "shared-key", "q_acme");
    store.setQuoteId("user-1", "ZEUS", "shared-key", "q_zeus");

    expect(store.getQuoteId("user-1", "ACME", "shared-key")).toBe("q_acme");
    expect(store.getQuoteId("user-1", "ZEUS", "shared-key")).toBe("q_zeus");
  });

  it("overwrites only the matching user+symbol+key entry", () => {
    const store = new MemoryStore();

    store.setQuoteId("user-1", "ACME", "shared-key", "q_old");
    store.setQuoteId("user-1", "ZEUS", "shared-key", "q_zeus");
    store.setQuoteId("user-1", "ACME", "shared-key", "q_new");

    expect(store.getQuoteId("user-1", "ACME", "shared-key")).toBe("q_new");
    expect(store.getQuoteId("user-1", "ZEUS", "shared-key")).toBe("q_zeus");
  });

  it("does not collide when segments contain ::", () => {
    const store = new MemoryStore();
    store.setQuoteId("alice::ACME::x::bob", "ACME", "y", "q_weird");
    store.setQuoteId("alice", "ACME", "x::bob::ACME::y", "q_other");

    expect(store.getQuoteId("alice::ACME::x::bob", "ACME", "y")).toBe(
      "q_weird",
    );
    expect(store.getQuoteId("alice", "ACME", "x::bob::ACME::y")).toBe(
      "q_other",
    );
    expect(
      encodeIdempotencyLookupKey("alice::ACME::x::bob", "ACME", "y"),
    ).not.toBe(encodeIdempotencyLookupKey("alice", "ACME", "x::bob::ACME::y"));
  });
});
