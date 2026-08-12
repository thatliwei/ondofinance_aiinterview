import { describe, expect, it } from "vitest";
import { SYMBOL_CONFIG } from "../src/config";
import { computeQuotePrices, priceForSide } from "../src/domain";

describe("src/domain pricing", () => {
  describe("ACME pricing example", () => {
    const prices = computeQuotePrices(SYMBOL_CONFIG.ACME, "-1000000.00");

    it("uses inventory ratio -0.5", () => {
      expect(Number(prices.inventory_ratio)).toBe(-0.5);
    });

    it("produces bid ≈ 100.00 and ask ≈ 100.12", () => {
      expect(prices.bid).toBe("100.00");
      expect(prices.ask).toBe("100.12");
    });

    it("BUY uses ask near 100.12", () => {
      expect(priceForSide(prices, "BUY")).toBe("100.12");
    });

    it("SELL uses bid near 100.00", () => {
      expect(priceForSide(prices, "SELL")).toBe("100.00");
    });

    it("exposes expected intermediate shift and half-spread bps", () => {
      // shift_bps = -(-0.5) * 12 = 6
      // half_spread_bps = 5 + 0.5 * 4 / 2 = 6
      expect(Number(prices.shift_bps)).toBe(6);
      expect(Number(prices.half_spread_bps)).toBe(6);
      expect(prices.shifted_mid).toBe("100.06");
    });
  });

  describe("ZEUS at flat inventory", () => {
    it("centers mid on reference with base spread only", () => {
      const prices = computeQuotePrices(SYMBOL_CONFIG.ZEUS, "0.00");

      expect(Number(prices.inventory_ratio)).toBe(0);
      expect(Number(prices.shift_bps)).toBe(0);
      // half_spread = 8 + 0 = 8 bps → bid/ask around 250
      expect(prices.shifted_mid).toBe("250.00");
      expect(prices.bid).toBe("249.80");
      expect(prices.ask).toBe("250.20");
    });
  });
});
