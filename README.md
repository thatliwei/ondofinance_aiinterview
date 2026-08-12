# In-Memory Quote Service

Interview exercise: a small firm-quote service for a fictional trading platform.

| | |
|---|---|
| **Language** | TypeScript |
| **Scope** | 3 main APIs · data model · in-memory storage · configuration |

---

## Background

Build a small in-memory quote service. The platform quotes users a price to buy or sell an asset and tracks its own **signed inventory exposure**. When inventory gets too one-sided, quoted prices should shift to encourage trades that reduce risk.

This is intentionally self-contained. Use whatever AI tool you normally use, but screen-share the whole time (including AI interactions). Talk through decisions as if pairing.

You may use any language and lightweight HTTP framework. Go, Python, or TypeScript are all fine. If framework setup eats time, implement the core service as a class/module/package with tests and explain how you would wrap it in HTTP.

We care more about **decomposition, judgment, use of AI, and verification** than perfect syntax or production polish.

---

## Domain model

- Signed inventory per symbol, expressed in **USD notional**
- **Positive** inventory → platform is long
- **Negative** inventory → platform is short
- User **BUY** → platform becomes more short
- User **SELL** → platform becomes more long

The service generates **firm quotes**. A firm quote reserves risk capacity for a short time:

- If accepted before expiry → reservation becomes **filled inventory**
- If expired → reservation no longer counts

Use an **in-memory store only**. No database, auth, background jobs, external market data, or frontend required.

---

## Configuration

Starter config (port into your language of choice):

```ts
QUOTE_TTL_SECONDS = 30

SYMBOL_CONFIG = {
  ACME: {
    reference_price: "100.00",
    inventory_limit_usd: "2000000.00",
    base_spread_bps: "5",
    shift_coefficient_bps: "12",
    width_coefficient_bps: "4",
    max_order_notional_usd: "50000.00",
  },
  ZEUS: {
    reference_price: "250.00",
    inventory_limit_usd: "1000000.00",
    base_spread_bps: "8",
    shift_coefficient_bps: "20",
    width_coefficient_bps: "10",
    max_order_notional_usd: "25000.00",
  },
}

INITIAL_INVENTORY_USD = {
  ACME: "-1000000.00",
  ZEUS: "0.00",
}
```

Prefer decimal or fixed-point money handling. If you use floats for speed, call out the tradeoff.

---

## Quote formula

For a symbol, compute the quote using **current effective inventory before** the incoming quote:

```text
effective_inventory = filled_inventory + active_unexpired_quote_reservations

inventory_ratio = effective_inventory_usd / inventory_limit_usd

shift_bps = -inventory_ratio * shift_coefficient_bps

shifted_mid = reference_price * (1 + shift_bps / 10_000)

half_spread_bps =
  base_spread_bps + abs(inventory_ratio) * width_coefficient_bps / 2

bid = shifted_mid * (1 - half_spread_bps / 10_000)
ask = shifted_mid * (1 + half_spread_bps / 10_000)
```

| Side | Price used |
|------|------------|
| User **BUY** | ask |
| User **SELL** | bid |

Round returned prices consistently to **cents**.

### Pricing example (ACME)

| Input | Value |
|-------|-------|
| Initial inventory | -$1,000,000 |
| Limit | $2,000,000 |
| Reference price | $100 |
| Base spread | 5 bps |
| Shift coefficient | 12 bps |
| Width coefficient | 4 bps |

```text
inventory_ratio = -1_000_000 / 2_000_000 = -0.5
```

Expected result (approx.):

| | |
|---|---|
| bid | ≈ `100.00` |
| ask | ≈ `100.12` |

A **BUY** quote for **100** shares of ACME should return a price near **$100.12**.

### Risk checks

```text
risk_notional = quantity * reference_price
```

Use reference price for risk-limit checks so they do not depend on the final rounded quote price.

---

## Required APIs

Implement as HTTP endpoints, or equivalent functions if you skip HTTP wiring.

### 1. Create quote — `POST /quotes`

**Request**

```json
{
  "user_id": "user-1",
  "idempotency_key": "abc-123",
  "symbol": "ACME",
  "side": "BUY",
  "quantity": "100"
}
```

**Response**

```json
{
  "quote_id": "q_...",
  "symbol": "ACME",
  "side": "BUY",
  "quantity": "100",
  "price": "100.12",
  "expires_at": "2026-05-14T20:31:00Z",
  "inventory_before_usd": "-1000000.00",
  "reserved_delta_usd": "-10000.00",
  "status": "ACTIVE"
}
```

**Rules**

- Validate symbol, side, quantity, and max order notional
- Active unexpired quotes count toward effective inventory
- Expired quotes do **not** count toward effective inventory
- Reject if accepting would push **absolute** effective inventory above the inventory limit
- Concurrent quote requests must not allow the inventory limit to be exceeded

**Idempotency (implementation contract)**

Idempotency is scoped by **`(user_id, symbol, idempotency_key)`**, not by `user_id + idempotency_key` alone.

| Case | Behavior | Reason |
|------|----------|--------|
| Same user + key + **same symbol**, same side/qty, quote still ACTIVE | Return the **same** quote; do **not** reserve again | Safe retries must not double-reserve risk on that symbol |
| Same user + key + **different symbols** (e.g. ACME and ZEUS) | Two **independent** quotes | Inventory and locks are per symbol; the same client key may be reused across books without conflict |
| Same user + key + same symbol, but **different side or quantity** while quote is ACTIVE/ACCEPTED | Reject with **`IDEMPOTENCY_CONFLICT`** (HTTP 409) | Silent mismatch would return the wrong firm quote (e.g. BUY vs SELL) |
| Same user + key + same symbol, but previous quote is **past TTL** | Mark old quote **`EXPIRED`**, mint a **new** ACTIVE quote (key reusable) | Expired quotes no longer reserve capacity; a retry should be able to get a fresh firm quote |


### 2. Accept quote — `POST /quotes/{quote_id}/accept`

**Rules**

- If active and unexpired → mark accepted
- Accepted quotes become filled inventory
- Accepting the same quote twice is **idempotent**
- Expired quotes cannot be accepted
- Unknown quote IDs → clear error

### 3. Inspect risk state — `GET /risk/{symbol}`

Return enough information to debug the service:

```json
{
  "symbol": "ACME",
  "filled_inventory_usd": "-1010000.00",
  "active_reserved_inventory_usd": "0.00",
  "effective_inventory_usd": "-1010000.00",
  "inventory_limit_usd": "2000000.00"
}
```

---

## Required tests

Include enough tests that you would be comfortable deploying the core logic. At minimum:

- [ ] ACME pricing example
- [ ] Idempotent quote creation does not double-reserve
- [ ] Expired quotes no longer count toward risk
- [ ] Accepting a quote updates filled inventory and is idempotent
- [ ] Concurrent quote creation cannot exceed the inventory limit

You do not need perfect production-grade coverage. Prioritize the **risky behaviors**.

---

## Delivery

**GitHub:** final result — add both yourself and Cyrus (`adamj1232` / `cyrusondo`).

---

## Later considerations

- Scaling
- Multiple users on both sides of trades
- Hard quote — contractual requirement to fill
