import { describe, expect, it } from "vitest";
import {
  APP_CONFIG,
  INITIAL_INVENTORY_USD,
  QUOTE_TTL_SECONDS,
  SYMBOL_CONFIG,
} from "../src/config";

const REQUIRED_SYMBOL_FIELDS = [
  "reference_price",
  "inventory_limit_usd",
  "base_spread_bps",
  "shift_coefficient_bps",
  "width_coefficient_bps",
  "max_order_notional_usd",
] as const;

const MONEY_PATTERN = /^-?\d+(\.\d{1,2})?$/;
const BPS_PATTERN = /^\d+(\.\d+)?$/;

const MONEY_FIELDS = [
  "reference_price",
  "inventory_limit_usd",
  "max_order_notional_usd",
] as const;

const BPS_FIELDS = [
  "base_spread_bps",
  "shift_coefficient_bps",
  "width_coefficient_bps",
] as const;

describe("src/config", () => {
  describe("SYMBOL_CONFIG required fields", () => {
    it("every symbol entry has all required fields", () => {
      for (const [symbol, config] of Object.entries(SYMBOL_CONFIG)) {
        for (const field of REQUIRED_SYMBOL_FIELDS) {
          expect(config, `${symbol} missing ${field}`).toHaveProperty(field);
          expect(
            (config as Record<string, unknown>)[field],
            `${symbol}.${field} should be defined`,
          ).toBeDefined();
        }
      }
    });
  });

  describe("INITIAL_INVENTORY_USD symbol keys", () => {
    it("contains exactly the same symbol keys as SYMBOL_CONFIG", () => {
      expect(Object.keys(INITIAL_INVENTORY_USD).sort()).toEqual(
        Object.keys(SYMBOL_CONFIG).sort(),
      );
    });
  });

  describe("APP_CONFIG", () => {
    it("quote_ttl_seconds equals QUOTE_TTL_SECONDS", () => {
      expect(APP_CONFIG.quote_ttl_seconds).toBe(QUOTE_TTL_SECONDS);
    });

    it("symbol_config is the same object as SYMBOL_CONFIG", () => {
      expect(APP_CONFIG.symbol_config).toBe(SYMBOL_CONFIG);
    });

    it("initial_inventory_usd is the same object as INITIAL_INVENTORY_USD", () => {
      expect(APP_CONFIG.initial_inventory_usd).toBe(INITIAL_INVENTORY_USD);
    });
  });

  describe("shape / format guards", () => {
    it("money fields look like decimal strings", () => {
      for (const [symbol, config] of Object.entries(SYMBOL_CONFIG)) {
        for (const field of MONEY_FIELDS) {
          expect(
            config[field],
            `${symbol}.${field}`,
          ).toMatch(MONEY_PATTERN);
        }
      }

      for (const [symbol, value] of Object.entries(INITIAL_INVENTORY_USD)) {
        expect(value, `INITIAL_INVENTORY_USD.${symbol}`).toMatch(MONEY_PATTERN);
      }
    });

    it("bps fields look like numeric strings", () => {
      for (const [symbol, config] of Object.entries(SYMBOL_CONFIG)) {
        for (const field of BPS_FIELDS) {
          expect(config[field], `${symbol}.${field}`).toMatch(BPS_PATTERN);
        }
      }
    });

    it("inventory_limit_usd and max_order_notional_usd are positive for every symbol", () => {
      for (const [symbol, config] of Object.entries(SYMBOL_CONFIG)) {
        expect(
          Number(config.inventory_limit_usd),
          `${symbol}.inventory_limit_usd`,
        ).toBeGreaterThan(0);
        expect(
          Number(config.max_order_notional_usd),
          `${symbol}.max_order_notional_usd`,
        ).toBeGreaterThan(0);
      }
    });

    it("reference_price is positive for every symbol", () => {
      for (const [symbol, config] of Object.entries(SYMBOL_CONFIG)) {
        expect(
          Number(config.reference_price),
          `${symbol}.reference_price`,
        ).toBeGreaterThan(0);
      }
    });
  });
});
