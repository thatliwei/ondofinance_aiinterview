import type {
  AppConfig,
  InitialInventoryMap,
  SymbolConfigMap,
} from "./types";

export type {
  AppConfig,
  Bps,
  InitialInventoryMap,
  Money,
  SymbolConfig,
  SymbolConfigMap,
} from "./types";

/** Firm-quote time-to-live in seconds. */
export const QUOTE_TTL_SECONDS = 30;

/** Per-symbol pricing and risk parameters (starter config). */
export const SYMBOL_CONFIG = {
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
} as const satisfies SymbolConfigMap;

/** Starting filled inventory (USD notional) per symbol. */
export const INITIAL_INVENTORY_USD = {
  ACME: "-1000000.00",
  ZEUS: "0.00",
} as const satisfies InitialInventoryMap;

/** Known symbol codes from starter config. */
export type SymbolCode = keyof typeof SYMBOL_CONFIG;

/** Bundled application starter configuration. */
export const APP_CONFIG = {
  quote_ttl_seconds: QUOTE_TTL_SECONDS,
  symbol_config: SYMBOL_CONFIG,
  initial_inventory_usd: INITIAL_INVENTORY_USD,
} as const satisfies AppConfig;
