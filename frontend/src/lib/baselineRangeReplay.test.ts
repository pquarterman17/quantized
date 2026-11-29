// Replaying a saved Baseline result's range: refused with the reason when it no longer fits, never widened.

import { describe, expect, it } from "vitest";

import { baselineRangeReplay, recordedRange } from "./baselineRangeReplay";
import { baselineSeed } from "../components/workshops/baseline/baselineReopen";
import type { Dataset } from "./types";

const T = Array.from({ length: 30 }, (_, i) => i);
const ds: Dataset = { id: "d", name: "d", excludedRows: [12], data: { time: T, values: T.map((x) => [x]), labels: ["y"], units: [""], metadata: {} } };

describe("baselineRangeReplay", () => {
  it("replays an X range and a row range as recorded", () => {
    expect(baselineRangeReplay(ds, { x: [5, 20] }, null)).toEqual({ ok: true, patch: { range: { lo: 5, hi: 20, source: "typed" }, rowRange: null, rowIds: null } });
    expect(baselineRangeReplay(ds, { rows: [3, 9] }, null)).toMatchObject({ ok: true, patch: { rowRange: { from: 3, to: 9 }, range: null } });
  });
  it("refuses rows beyond the worksheet and too few points, with the reason", () => {
    const beyond = baselineRangeReplay(ds, { rows: [25, 60] }, null);
    expect(beyond).toMatchObject({ ok: false });
    expect((beyond as { reason: string }).reason).toMatch(/cannot be replayed: .*beyond the worksheet's 30 rows/);
    const few = baselineRangeReplay(ds, { x: [4, 5.5] }, null);
    expect((few as { reason: string }).reason).toMatch(/holds 2 points, fewer than the 3/);
  });
  it("counts the points the analysis view keeps: the excluded row is out", () => {
    const r = baselineRangeReplay(ds, { rows: [11, 13] }, null);
    expect((r as { reason: string }).reason).toMatch(/holds 2 points/);
  });
  it("reads a recorded range out of a result's settings, and nothing else", () => {
    expect(recordedRange({ x: [1, 2], rows: [0, 4] })).toEqual({ x: [1, 2], rows: [0, 4] });
    expect(recordedRange({ x: [1, "a"] })).toBeNull();
    expect(recordedRange(undefined)).toBeNull();
    expect(baselineSeed({ method: "als", fitRange: { x: [1, 9] } } as never, { lam: 1 } as never)?.fitRange).toEqual({ x: [1, 9] });
  });
});
