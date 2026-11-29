import { describe, expect, it, vi } from "vitest";

import { fitRangeRecord, fitRangeRefusal, fitRangeText } from "./analysisRangeRule";
import { parseFitSpec } from "./fitSpecParse";
import { fitReplayRefusal } from "./fitReplayRefusal";
import { templateFitRequest } from "./fitTemplateReplay";
import type { Dataset } from "./types";

const ds = (rows: number): Dataset => ({
  id: "d", name: "d",
  data: { time: Array.from({ length: rows }, (_, i) => i), values: Array.from({ length: rows }, (_, i) => [i]), labels: ["y"], units: [""], metadata: {} },
});

describe("the one fit-range predicate", () => {
  it("refuses a From not below To, in X and in rows, and rows off the sheet", () => {
    expect(fitRangeRefusal({ range: { lo: 5, hi: 5 } }, 10)).toMatch(/From \(5\) must be below its To \(5\)/);
    expect(fitRangeRefusal({ range: { lo: 7, hi: 2 } }, 10)).toMatch(/From \(7\) must be below its To \(2\)/);
    expect(fitRangeRefusal({ rowRange: { from: 6, to: 2 } }, 10)).toMatch(/first row \(7\) must not be after its last row \(3\)/);
    expect(fitRangeRefusal({ rowRange: { from: 2, to: 11 } }, 10)).toMatch(/beyond the worksheet's 10 rows/);
    expect(fitRangeRefusal({ range: { lo: 1, hi: 2 }, rowRange: { from: 0, to: 9 } }, 10)).toBeNull();
  });

  it("counts points against free parameters only when a range is set", () => {
    expect(fitRangeRefusal({ range: { lo: 0, hi: 1 } }, 10, { points: 2, free: 3 })).toMatch(/holds 2 points, fewer than the model's 3 free parameters/);
    expect(fitRangeRefusal({ range: { lo: 0, hi: 1 } }, 10, { points: 3, free: 3 })).toBeNull();
    expect(fitRangeRefusal(null, 10, { points: 1, free: 3 })).toBeNull(); // the whole data keeps its own behaviour
  });

  it("states and records the range, rows 1-based in words and 0-based in the record", () => {
    expect(fitRangeText({ rowRange: { from: 19, to: 84 } })).toBe("rows 20 – 85");
    expect(fitRangeText({ range: { lo: 2.5, hi: 7 } })).toBe("X 2.5 – 7");
    expect(fitRangeText(null)).toBeNull();
    expect(fitRangeRecord({ rowRange: { from: 19, to: 84 } })).toEqual({ rows: [19, 84] });
    expect(fitRangeRecord({ range: { lo: 2.5, hi: 7 } })).toEqual({ x: [2.5, 7] });
    expect(fitRangeRecord({})).toBeUndefined();
  });

  it("survives the .dwk read side, and a malformed record is dropped, never half-read", () => {
    expect(parseFitSpec({ model: "Linear", fitRange: { x: [1, 2], rows: [3, 9] } })?.fitRange).toEqual({ x: [1, 2], rows: [3, 9] });
    expect(parseFitSpec({ model: "Linear", fitRange: { rows: [1.5, 4] } })?.fitRange).toBeUndefined();
    expect(parseFitSpec({ model: "Linear", fitRange: "x" })?.fitRange).toBeUndefined();
  });

  it("is the one a saved fit's replay calls", () => {
    expect(fitReplayRefusal(ds(10), { model: "Linear" })).toBeNull();
    expect(fitReplayRefusal(ds(10), { model: "Linear", fitRange: { rows: [3, 20] } })).toMatch(/cannot be replayed: rows 4-21 is beyond the worksheet's 10 rows/);
    expect(fitReplayRefusal(ds(10), { model: "Linear", fitRange: { x: [4, 2] } })).toMatch(/must be below its To/);
    expect(fitReplayRefusal(ds(10), { model: "Linear", rowIds: [1, 2], sourceRowCount: 12 })).toMatch(/10 rows now, 12 when fitted/);
    expect(fitReplayRefusal(ds(10), { model: "Linear", rowIds: [1, 2], sourceRowCount: 10, p0: [1, 2, 3] }, 2)).toMatch(/holds 2 points, fewer than the model's 3 free parameters/);
  });

  it("is the one a fit template's replay calls", async () => {
    const rows = [{ name: "m", start: "1", min: "", max: "", fixed: false }, { name: "b", start: "0", min: "", max: "", fixed: false }];
    const base = { version: 1 as const, model: "Linear", weight: "none" as const, rows };
    const guess = vi.fn();
    await expect(templateFitRequest(ds(10), { ...base, range: { lo: 8, hi: 3 } }, guess)).rejects.toThrow(/must be below its To/);
    await expect(templateFitRequest(ds(10), { ...base, range: { lo: 2, hi: 2.5 } }, guess)).rejects.toThrow(/fewer than the model's 2 free parameters/);
    const ok = await templateFitRequest(ds(10), { ...base, range: { lo: 2, hi: 5 } }, guess);
    expect(ok.request.x).toEqual([2, 3, 4, 5]);
  });
});
