// The Reshape and combine operations (transpose, stack, unstack, join, merge, split, algebra, dedupe, fill missing,
// standardize, the SIMS and averaging ops) are whole-worksheet commands BY DESIGN: they have no range UI, and a subset
// range set in any analysis window does not touch them. A join, a transpose or a stack of a subset would silently change
// what the result means; the owner asked for ranges in analyses, not in worksheet restructuring
// (docs/analysis_range_contract.md, "Known limits").

import { beforeEach, describe, expect, it } from "vitest";

import { seedAnalysisSelection, useAnalysisSelection } from "../store/analysisSelection";
import { useApp } from "../store/useApp";
import { computeTransform } from "./transformRun";
import type { Dataset } from "./types";

const X = [0, 1, 2, 3, 4, 5];
const SHEET: Dataset = { id: "d1", name: "run.csv", data: { time: X, values: X.map((x) => [x * 10]), labels: ["v"], units: [""], metadata: {} } };

beforeEach(() => {
  useAnalysisSelection.setState({ toolId: null, selection: null, parked: {}, offeredRanges: {} });
  useApp.setState({ datasets: [SHEET], activeId: "d1", selection: null });
});

describe("whole-worksheet transforms ignore a subset range", () => {
  it("stack and transpose read every row while rows 2-3 are the range of an open analysis", async () => {
    for (const tool of ["peaks", "signal-processing", "baseline"]) {
      seedAnalysisSelection(tool, "tool-default");
      useAnalysisSelection.getState().updateItem("d1", { rowRange: { from: 1, to: 2 } }, tool);
    }
    const stacked = await computeTransform({ op: "stack", channels: [0] }, SHEET, []);
    expect(stacked.data.time.length).toBe(X.length);
    expect(stacked.preview.inputs[0]).toMatchObject({ rows: X.length });
    const flipped = await computeTransform({ op: "transpose" }, SHEET, []);
    expect(flipped.data.labels.length + 1).toBeGreaterThanOrEqual(X.length); // one column per source row
  });
});
