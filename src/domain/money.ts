import Decimal from "decimal.js";
import type { Money } from "./primitives";

/** Configure decimal.js for inventory and pricing math (avoid float drift). */
Decimal.set({ precision: 40, rounding: Decimal.ROUND_HALF_UP });

/** Values accepted by decimal helpers (string, number, or Decimal). */
export type DecimalValue = Decimal.Value;

/** Parse a money/bps/quantity string (or number) into a Decimal. */
export function toDecimal(value: DecimalValue): Decimal {
  return new Decimal(value);
}

/** Round half-up to cents (2 decimal places). */
export function roundToCents(value: DecimalValue): Decimal {
  return toDecimal(value).toDecimalPlaces(2, Decimal.ROUND_HALF_UP);
}

/** Format as a fixed 2-decimal money string, e.g. `"100.12"`. */
export function formatMoney(value: DecimalValue): Money {
  return roundToCents(value).toFixed(2);
}

/** Add two decimal values. */
export function add(a: DecimalValue, b: DecimalValue): Decimal {
  return toDecimal(a).plus(b);
}

/** Subtract `b` from `a`. */
export function subtract(a: DecimalValue, b: DecimalValue): Decimal {
  return toDecimal(a).minus(b);
}

/** Multiply two decimal values. */
export function multiply(a: DecimalValue, b: DecimalValue): Decimal {
  return toDecimal(a).times(b);
}

/** Divide `a` by `b`. */
export function divide(a: DecimalValue, b: DecimalValue): Decimal {
  return toDecimal(a).div(b);
}

/** Absolute value. */
export function abs(value: DecimalValue): Decimal {
  return toDecimal(value).abs();
}

/** Negate a value (used for BUY reservations → platform more short). */
export function negate(value: DecimalValue): Decimal {
  return toDecimal(value).negated();
}

/**
 * Compare absolute magnitudes.
 * @returns `-1` if `|a| < |b|`, `0` if equal, `1` if `|a| > |b|`
 */
export function compareAbs(a: DecimalValue, b: DecimalValue): number {
  return abs(a).comparedTo(abs(b));
}

export { Decimal };
