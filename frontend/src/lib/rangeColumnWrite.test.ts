// The new-column rule (owner decision 3): a transform's output lands on the range's rows by
// SOURCE row and every other row is blank. Pinned on a smoothing transform against scipy:
// tests/fixtures/wire/range_core.json holds scipy's savgol_filter over exactly the subset
// (tests/test_range_core_scipy.py recomputes it).

import { describe, expect, it } from "vitest";

import fixture from "../../../tests/fixtures/wire/range_core.json";
import type { AnalysisSelectionItem } from "./analysisSelection";
import { analysisSubsetRows, placeOnSourceRows } from "./rangeColumnWrite";
import type { Dataset } from "./types";

const ds: Dataset = {
  id: "d", name: "d", excludedRows: fixture.excludedRows,
  data: { time: fixture.x, values: fixture.y.map((v) => [v]), labels: ["y"], units: [""], metadata: {} },
};
const item = (over: Partial<AnalysisSelectionItem>): AnalysisSelectionItem =>
  ({ datasetId: "d", xKey: null, yKeys: [0], errorBindings: [], errorKeys: {}, factorKeys: [], rowIds: null, range: null, roi: null, ...over });

describe("analysisSubsetRows", () => {
  it("is the row range's source rows minus the excluded one", () => {
    expect(analysisSubsetRows(ds, item({ rowRange: { from: fixture.rangeFrom, to: fixture.rangeTo } }))).toEqual(fixture.subsetRows);
  });
  it("an X range selects the same rows by value, ends included", () => {
    const lo = fixture.x[fixture.rangeFrom];
    const hi = fixture.x[fixture.rangeTo];
    expect(analysisSubsetRows(ds, item({ range: { lo, hi, source: "typed" } }))).toEqual(fixture.subsetRows);
  });
});

describe("placeOnSourceRows on a smoothing transform", () => {
  it("writes scipy's savgol values on the range's rows and leaves every other row blank", () => {
    const rows = analysisSubsetRows(ds, item({ rowRange: { from: fixture.rangeFrom, to: fixture.rangeTo } }));
    const column = placeOnSourceRows(ds.data.time.length, rows, fixture.smoothed);
    expect(column).toHaveLength(fixture.y.length);
    fixture.smoothed.forEach((v, i) => expect(column[rows[i]]).toBeCloseTo(v, 12));
    column.forEach((v, row) => {
      if (!rows.includes(row)) expect(Number.isNaN(v)).toBe(true); // before, after, and the excluded row inside
    });
    expect(Number.isNaN(column[fixture.excludedRows[0]])).toBe(true);
  });
  it("refuses a transform that returned the wrong number of values, rather than mis-placing them", () => {
    expect(() => placeOnSourceRows(10, [1, 2, 3], [1, 2])).toThrow(/2 values for 3 rows/);
    expect(() => placeOnSourceRows(10, [1, 12], [1, 2])).toThrow(/Row 13 is not on the worksheet/);
  });
});
