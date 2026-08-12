import type { Money, Symbol } from "./primitives";

/** Per-symbol inventory and risk snapshot for debugging / limit checks. */
export type RiskState = {
  symbol: Symbol;
  filled_inventory_usd: Money;
  active_reserved_inventory_usd: Money;
  effective_inventory_usd: Money;
  inventory_limit_usd: Money;
};
