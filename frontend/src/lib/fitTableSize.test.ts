import { describe, expect, it } from "vitest";

import { tableSizeByRows, tableSizeFor } from "./fitTableSize";

const rows = [["Parameter", "Value"], ["A", "5.03 ± 0.10"], ["τ", "2.84 ± 0.10"], ["C", "0.417 ± 0.032"], ["R²", "0.98985"], ["Reduced χ²", "0.6616"]];

describe("tableSizeFor", () => {
  it("sizes the box to its text on a big plot: rows about as tall as the text, not 225 px of tall rows", () => {
    const [w, h] = tableSizeFor(rows, { w: 824, h: 680 });
    expect(w * 824).toBeLessThan(220); // was 0.32 * 824 = 264
    expect(w * 824).toBeGreaterThan(120); // the longest cells still fit
    expect(h * 680).toBeCloseTo(6 * 18, 5); // was 0.33 * 680 = 224
  });
  it("is the same table whichever tile it lands on: the share follows the frame, the px size does not", () => {
    const [w1, h1] = tableSizeFor(rows, { w: 800, h: 600 });
    const [w2, h2] = tableSizeFor(rows, { w: 400, h: 300 });
    expect(w1 * 800).toBeCloseTo(w2 * 400, 5);
    expect(h1 * 600).toBeCloseTo(h2 * 300, 5);
  });
  it("never takes more than 60% of a small frame", () => {
    const [w, h] = tableSizeFor(rows, { w: 150, h: 60 });
    expect(w).toBeLessThanOrEqual(0.6);
    expect(h).toBeLessThanOrEqual(0.6);
  });
  it("falls back to the by-rows share when the frame is unknown", () => {
    expect(tableSizeFor(rows, null)).toEqual(tableSizeByRows(rows.length));
  });
});
