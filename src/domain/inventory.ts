import type { Money } from "./primitives";
import type { Quote } from "./quote";
import { add, formatMoney, toDecimal } from "./money";

/**
 * Whether a firm quote still reserves risk capacity.
 * Requires `status === "ACTIVE"` and `expires_at` strictly after `now`.
 */
export function isActiveUnexpiredReservation(
  quote: Quote,
  now: Date,
): boolean {
  if (quote.status !== "ACTIVE") {
    return false;
  }
  return Date.parse(quote.expires_at) > now.getTime();
}

/** Sum signed `reserved_delta_usd` across active, unexpired quotes. */
export function sumActiveReservedInventory(
  quotes: readonly Quote[],
  now: Date,
): Money {
  let total = toDecimal(0);
  for (const quote of quotes) {
    if (isActiveUnexpiredReservation(quote, now)) {
      total = add(total, quote.reserved_delta_usd);
    }
  }
  return formatMoney(total);
}

/**
 * Effective inventory used for pricing and limit checks:
 * `filled_inventory + active_unexpired_quote_reservations`.
 */
export function computeEffectiveInventory(
  filledInventoryUsd: Money,
  quotes: readonly Quote[],
  now: Date,
): Money {
  return formatMoney(
    add(filledInventoryUsd, sumActiveReservedInventory(quotes, now)),
  );
}
