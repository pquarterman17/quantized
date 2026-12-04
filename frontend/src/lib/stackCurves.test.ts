import { describe, expect, it } from "vitest";

import { curveRange, parseSteps, stackOffsets, stackSpan } from "./stackCurves";

const C = [{ min: 0, max: 10 }, { min: 0, max: 10 }, { min: 5, max: 8 }];
const base = { mode: "constant" as const, unit: "data" as const, step: 3, steps: [], log: false };

describe("stackCurves", () => {
  it("a constant step lifts each curve one step above the one before", () => {
    expect(stackOffsets(C, base)).toEqual([0, 3, 6]);
  });
  it("percent of the axis is a share of the span of the unstacked curves", () => {
    expect(stackSpan(C)).toBe(10);
    expect(stackOffsets(C, { ...base, unit: "percent", step: 50 })).toEqual([0, 5, 10]);
  });
  it("a list of steps cumulates and its last entry repeats", () => {
    expect(stackOffsets(C, { ...base, mode: "list", steps: [1, 4] })).toEqual([0, 1, 5]);
    expect(stackOffsets(C, { ...base, mode: "list", steps: [2] })).toEqual([0, 2, 4]);
  });
  it("auto leaves no overlap: each curve's drawn bottom clears the previous drawn top", () => {
    const o = stackOffsets(C, { ...base, mode: "auto" });
    for (let i = 1; i < C.length; i++) expect(C[i].min + o[i]).toBeGreaterThanOrEqual(C[i - 1].max + o[i - 1]);
    expect(o[0]).toBe(0);
  });
  it("on a log axis a step is decades and auto clears the previous top by whole decades", () => {
    const L = [{ min: 1, max: 100 }, { min: 1, max: 100 }];
    expect(stackOffsets(L, { ...base, log: true, step: 2 })).toEqual([0, 2]);
    expect(stackOffsets(L, { ...base, mode: "auto", log: true })).toEqual([0, 2]); // 100 / 1 = 2 decades
    expect(stackOffsets(L, { ...base, unit: "percent", step: 50, log: true })).toEqual([0, 50]); // percent has no meaning on a log axis: read as decades
  });
  it("the range of a curve survives a very long column, skips gaps, and takes positive values only on a log axis", () => {
    const rows = Array.from({ length: 300_000 }, (_, i) => [i, i % 7 === 0 ? NaN : i - 10]);
    expect(curveRange(rows, 1, 2, false)).toEqual({ min: -18, max: 2 * 299_988 });
    expect(curveRange(rows, 1, 1, true).min).toBe(1);
    expect(curveRange([[0, NaN]], 1, 1, false)).toEqual({ min: 0, max: 0 });
  });
  it("a bad list parses to null; separators are free", () => {
    expect(parseSteps("1, 2;3 4")).toEqual([1, 2, 3, 4]);
    expect(parseSteps("1, x")).toBeNull();
    expect(parseSteps("")).toBeNull();
  });
});
