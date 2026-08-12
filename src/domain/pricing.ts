import type { SymbolConfig } from "../config/types";
import type { Money, Side } from "./primitives";
import {
  abs,
  divide,
  formatMoney,
  multiply,
  negate,
  toDecimal,
  type DecimalValue,
} from "./money";

/** Intermediate and final outputs of the inventory-aware quote formula. */
export type QuotePrices = {
  inventory_ratio: string;
  shift_bps: string;
  half_spread_bps: string;
  shifted_mid: Money;
  bid: Money;
  ask: Money;
};

/**
 * Compute bid/ask from symbol config and current effective inventory
 * (before applying the incoming quote's reservation).
 *
 * Implements the README shift/spread formula; returned bid/ask are rounded
 * to cents.
 */
export function computeQuotePrices(
  config: SymbolConfig,
  effectiveInventoryUsd: DecimalValue,
): QuotePrices {
  const inventoryRatio = divide(
    effectiveInventoryUsd,
    config.inventory_limit_usd,
  );

  const shiftBps = multiply(
    negate(inventoryRatio),
    config.shift_coefficient_bps,
  );

  const shiftedMid = multiply(
    config.reference_price,
    toDecimal(1).plus(divide(shiftBps, 10_000)),
  );

  const halfSpreadBps = toDecimal(config.base_spread_bps).plus(
    multiply(abs(inventoryRatio), config.width_coefficient_bps).div(2),
  );

  const bid = multiply(
    shiftedMid,
    toDecimal(1).minus(divide(halfSpreadBps, 10_000)),
  );
  const ask = multiply(
    shiftedMid,
    toDecimal(1).plus(divide(halfSpreadBps, 10_000)),
  );

  return {
    inventory_ratio: inventoryRatio.toString(),
    shift_bps: shiftBps.toString(),
    half_spread_bps: halfSpreadBps.toString(),
    shifted_mid: formatMoney(shiftedMid),
    bid: formatMoney(bid),
    ask: formatMoney(ask),
  };
}

/** Select trade price: user BUY pays ask; user SELL receives bid. */
export function priceForSide(prices: QuotePrices, side: Side): Money {
  return side === "BUY" ? prices.ask : prices.bid;
}
