import { describe, expect, it } from "vitest";
import {
  abs,
  add,
  compareAbs,
  divide,
  formatMoney,
  multiply,
  negate,
  roundToCents,
  subtract,
  toDecimal,
} from "../src/domain";

describe("src/domain money helpers", () => {
  describe("toDecimal / formatMoney / roundToCents", () => {
    it("parses money strings", () => {
      expect(toDecimal("100.00").toString()).toBe("100");
      expect(toDecimal("-1000000.00").toString()).toBe("-1000000");
    });

    it("formats to two decimal places", () => {
      expect(formatMoney("100")).toBe("100.00");
      expect(formatMoney("-1000000")).toBe("-1000000.00");
      expect(formatMoney("100.1")).toBe("100.10");
    });

    it("rounds half-up to cents", () => {
      expect(formatMoney("100.124")).toBe("100.12");
      expect(formatMoney("100.125")).toBe("100.13");
      expect(formatMoney("-100.125")).toBe("-100.13");
      expect(roundToCents("100.125").toFixed(2)).toBe("100.13");
    });
  });

  describe("arithmetic", () => {
    it("adds and subtracts without float drift", () => {
      expect(formatMoney(add("-1000000.00", "-10000.00"))).toBe("-1010000.00");
      expect(formatMoney(subtract("-1000000.00", "-10000.00"))).toBe(
        "-990000.00",
      );
    });

    it("multiplies quantity by reference price for risk notional", () => {
      expect(formatMoney(multiply("100", "100.00"))).toBe("10000.00");
      expect(formatMoney(multiply("100", "250.00"))).toBe("25000.00");
    });

    it("divides for inventory ratio", () => {
      const ratio = divide("-1000000.00", "2000000.00");
      expect(ratio.toNumber()).toBe(-0.5);
    });

    it("supports abs and negate", () => {
      expect(formatMoney(abs("-10000.00"))).toBe("10000.00");
      expect(formatMoney(negate("10000.00"))).toBe("-10000.00");
    });
  });

  describe("compareAbs", () => {
    it("compares absolute effective inventory against the limit", () => {
      expect(compareAbs("-1010000.00", "2000000.00")).toBe(-1);
      expect(compareAbs("-2000000.00", "2000000.00")).toBe(0);
      expect(compareAbs("-2000000.01", "2000000.00")).toBe(1);
    });
  });
});
