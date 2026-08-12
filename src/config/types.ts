/** Decimal money amount as a string, e.g. "100.00". */
export type Money = string;

/** Basis points as a string, e.g. "5". */
export type Bps = string;

/** Per-symbol pricing and risk configuration. */
export type SymbolConfig = {
  reference_price: Money;
  inventory_limit_usd: Money;
  base_spread_bps: Bps;
  shift_coefficient_bps: Bps;
  width_coefficient_bps: Bps;
  max_order_notional_usd: Money;
};

/** Map of symbol code → symbol configuration. */
export type SymbolConfigMap = Record<string, SymbolConfig>;

/** Map of symbol code → starting filled inventory (USD notional). */
export type InitialInventoryMap = Record<string, Money>;

/** Full application starter configuration. */
export type AppConfig = {
  quote_ttl_seconds: number;
  symbol_config: SymbolConfigMap;
  initial_inventory_usd: InitialInventoryMap;
};
