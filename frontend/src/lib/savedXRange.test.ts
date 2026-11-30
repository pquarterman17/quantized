import { describe, expect, it } from "vitest";

import { rangedSnapshotKey } from "./snapshotResultKey";
import { readRecordedXRange, recordXRange, withXRange } from "./savedXRange";
import { readRowsView } from "./readRowsView";
import { fitModelAnalysisResult } from "./fitModelAnalysisResult";
import type { Dataset } from "./types";

const SHEET: Dataset = {
  id: "d", name: "s", excludedRows: [2],
  data: { time: [0, 1, 2, 3, 4, 5], values: [[10], [11], [12], [13], [14], [15]], labels: ["y"], units: [""], metadata: {} },
};

describe("recorded X window", () => {
  it("reads only a finite lo <= hi record, and records the column's name", () => {
    expect(readRecordedXRange({ lo: 1, hi: 3, xName: "t" })).toEqual({ lo: 1, hi: 3, xName: "t" });
    expect(readRecordedXRange({ lo: 3, hi: 1 })).toBeNull();
    expect(readRecordedXRange({ lo: NaN, hi: 1 })).toBeNull();
    expect(readRecordedXRange([1, 2])).toBeNull();
    expect(recordXRange({ lo: 1, hi: 2 }, "t")).toEqual({ lo: 1, hi: 2, xName: "t" });
    expect(recordXRange({ lo: 1, hi: 2 }, 5)).toEqual({ lo: 1, hi: 2 });
  });

  it("is part of the key only when set, so every unranged key is unchanged", () => {
    const q = { tool: "acf" };
    expect(withXRange(q, null)).toBe(q);
    const plain = rangedSnapshotKey("p", "d", "f", q, null);
    expect(rangedSnapshotKey("p", "d", "f", q, null, null)).toBe(plain);
    const a = rangedSnapshotKey("p", "d", "f", q, null, { lo: 1, hi: 3 });
    const b = rangedSnapshotKey("p", "d", "f", q, null, { lo: 1, hi: 4 });
    expect(new Set([plain, a, b]).size).toBe(3);
  });
});

describe("readRowsView", () => {
  it("keeps the rows of the window that the analysis view keeps (source rows, not positions)", () => {
    // Row 2 is excluded; rows 1..4 leave 1, 3, 4.
    const view = readRowsView(SHEET, { rows: { from: 1, to: 4 } });
    expect(view.time).toEqual([1, 3, 4]);
    expect(view.values).toEqual([[11], [13], [14]]);
  });

  it("applies an X window over the time axis, ends included, and the whole view with none", () => {
    expect(readRowsView(SHEET, { x: { lo: 1, hi: 3 } }).time).toEqual([1, 3]);
    expect(readRowsView(SHEET, {}).time).toEqual([0, 1, 3, 4, 5]);
  });
});

describe("a builder records the rows it was given", () => {
  it("fit model: includedRows counts the view, not the source", () => {
    const fit = { response: "y", n: 3, n_dropped_missing: 0, summary: { r2: 1, adj_r2: 1, rmse: 0, mean_response: 1, n: 3 }, anova: [], parameter_estimates: [],
      effect_tests: [], ls_means: [], predicted: [], residual: [], se_fit: [], t_crit: 1, leverage_plots: [], alpha: 0.05, center_polynomials: true,
      model: { response: "y", factors: [], terms: [], center_polynomials: true, parameters: [], coefficients: [], covariance: [], df_error: 1, rmse: 0 } };
    const snap = { responseLabel: "y", termLabels: [], rowIds: [1, 3, 4], fit } as never;
    const recipe = { responseCol: 0, terms: [], kinds: {}, center: true } as never;
    const view = readRowsView(SHEET, { rows: { from: 1, to: 4 } });
    const items = (r: ReturnType<typeof fitModelAnalysisResult>) => (r.parameters?.inputs as { items: { rows: number; includedRows: number }[] }).items[0]!;
    expect(items(fitModelAnalysisResult("r", SHEET, recipe, snap, "2026-11-30T00:00:00Z", view))).toMatchObject({ rows: 6, includedRows: 3 });
    expect(items(fitModelAnalysisResult("r", SHEET, recipe, snap, "2026-11-30T00:00:00Z"))).toMatchObject({ rows: 6, includedRows: 5 });
  });
});
