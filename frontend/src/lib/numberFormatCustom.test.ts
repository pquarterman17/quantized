// Worksheet display formats beyond decimal / scientific / significant (W12): engineering, percent, thousands
// separators and the custom pattern subset. Each expected string is computed here independently (Intl, plain
// arithmetic), not by the code under test.

import { describe, expect, it } from "vitest";

import { formatNumber, sanitizeColumnProps, type NumberFormat } from "./columnProps";
import { formatCellNumber, formatEngineering, parseNumberPattern } from "./numberFormatCustom";

const fmt = (v: number | undefined, f: NumberFormat) => formatCellNumber(v, f, formatNumber);
const grouped = (v: number, d: number) => new Intl.NumberFormat("en-US", { minimumFractionDigits: d, maximumFractionDigits: d }).format(v);

describe("thousands separators", () => {
  it.each([1234567.891, -1234567.891, 999.5, 1000, 0.5, 12345678])("%s matches Intl", (v) => {
    expect(fmt(v, { kind: "decimal", digits: 2, thousands: true })).toBe(grouped(v, 2));
  });
  it("without the flag nothing is grouped", () => {
    expect(fmt(1234567.891, { kind: "decimal", digits: 2 })).toBe("1234567.89");
  });
});

describe("engineering", () => {
  it.each([
    [12345, 3, "12.345e+3"],
    [0.000123, 2, "123.00e-6"],
    [1, 1, "1.0e+0"],
    [999.9996, 3, "1.000e+3"],
    [-47000, 1, "-47.0e+3"],
    [0, 2, "0.00e+0"],
  ])("%s with %s digits", (v, d, want) => {
    expect(formatEngineering(v, d)).toBe(want);
  });
  it("the mantissa times its power of ten is the value, and the exponent is a multiple of 3", () => {
    for (const v of [3.3e-9, 4.7e4, 0.5, 123456789, -2.2e-4]) {
      const [m, e] = formatEngineering(v, 6).split("e");
      expect(Math.abs(Number(e)) % 3).toBe(0);
      expect(Math.abs(Number(m))).toBeGreaterThanOrEqual(1);
      expect(Math.abs(Number(m))).toBeLessThan(1000);
      expect(Number(m) * 10 ** Number(e)).toBeCloseTo(v, 12 - Math.floor(Math.log10(Math.abs(v))));
    }
  });
});

describe("percent", () => {
  it("multiplies by 100", () => {
    expect(fmt(0.1234, { kind: "percent", digits: 1 })).toBe("12.3%");
    expect(fmt(12.5, { kind: "percent", digits: 0, thousands: true })).toBe("1,250%");
  });
});

describe("custom pattern", () => {
  it.each([
    ["0.00", 3.14159, "3.14"],
    ["#,##0.0", 1234567.89, "1,234,567.9"],
    ["$#,##0.00", -1234.5, "-$1,234.50"],
    ["0.0%", 0.256, "25.6%"],
    ["0.00E+00", 12345, "1.23E+04"],
    ["0.00E+00", 0.00012, "1.20E-04"],
    ["000", 7, "007"],
    ["0.000 K", 4.2, "4.200 K"],
    ["0.0", -0.04, "0.0"],
  ])("%s on %s", (pattern, v, want) => {
    expect(fmt(v, { kind: "custom", digits: 0, pattern })).toBe(want);
  });
  it("refuses a pattern outside the subset with a reason", () => {
    for (const bad of ["", "#.##", "abc", "0.0.0", "0 0", `0${"0".repeat(60)}`, "0.000000000000000000"]) {
      expect(typeof parseNumberPattern(bad)).toBe("string");
    }
  });
  it("never evaluates the pattern: code-like text is a refused pattern or plain suffix text", () => {
    expect(typeof parseNumberPattern("0;alert(1)")).toBe("object"); // `;alert(1)` is only literal suffix text
    expect(fmt(5, { kind: "custom", digits: 0, pattern: "0;alert(1)" })).toBe("5;alert(1)");
  });
});

describe("missing values and saving", () => {
  it("a blank or non-finite cell is a dash in every kind", () => {
    for (const kind of ["decimal", "sci", "eng", "sig", "percent", "custom"] as const) {
      expect(fmt(undefined, { kind, digits: 2, pattern: "0.0" })).toBe("—");
      expect(fmt(Number.NaN, { kind, digits: 2, pattern: "0.0" })).toBe("—");
    }
  });
  it("a .dwk keeps the new kinds with their flags", () => {
    const back = sanitizeColumnProps({ 0: { format: { kind: "decimal", digits: 2, thousands: true } }, 1: { format: { kind: "custom", digits: 0, pattern: "0.0 K" } } }, 3);
    expect(back).toEqual({ 0: { format: { kind: "decimal", digits: 2, thousands: true } }, 1: { format: { kind: "custom", digits: 0, pattern: "0.0 K" } } });
  });
});
