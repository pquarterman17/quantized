// A typed X range is in the units of the plot's X column; a change of that column drops it (bug hunt 26, B4).
// A row range does not depend on X, so it survives.
import { beforeEach, describe, expect, it } from "vitest";

import type { Dataset } from "../lib/types";
import { seedAnalysisSelection, toolSelectionOf, useAnalysisSelection } from "./analysisSelection";
import { useApp } from "./useApp";

const SHEET: Dataset = {
  id: "d", name: "run.csv",
  data: { time: [0, 1, 2, 3, 4, 5], values: [100, 200, 300, 400, 500, 600].map((v) => [v, v / 10]), labels: ["col0", "y"], units: ["", ""], metadata: {} },
};
const item = () => toolSelectionOf(useAnalysisSelection.getState(), "peaks")!.items[0];

beforeEach(() => {
  useAnalysisSelection.setState({ toolId: null, selection: null, offeredRanges: {}, parked: {} });
  useApp.setState({ datasets: [SHEET], workbooks: [], activeId: "d", selectedIds: ["d"], xKey: null, yKeys: [1], status: "", rowRange: undefined });
  seedAnalysisSelection("peaks", "tool-default");
  useAnalysisSelection.getState().updateItem("d", { range: { lo: 1, hi: 3, source: "typed" }, rowRange: { from: 1, to: 4 } }, "peaks");
});

describe("applyRangePolicy and the plot's X column", () => {
  it("a re-seed on the same X keeps the typed range", () => {
    seedAnalysisSelection("peaks", "tool-default");
    expect(item().range).toMatchObject({ lo: 1, hi: 3 });
  });

  it("a new X column drops the typed X range, keeps the row range, and says so", () => {
    useApp.setState({ xKey: 0 });
    seedAnalysisSelection("peaks", "tool-default");
    expect(item().xKey).toBe(0);
    expect(item().range).toBeNull();
    expect(item().rowRange).toEqual({ from: 1, to: 4 });
    expect(useApp.getState().status).toContain("X range was cleared");
  });

  it("no range held: nothing to say", () => {
    useAnalysisSelection.getState().updateItem("d", { range: null }, "peaks");
    useApp.setState({ xKey: 0, status: "" });
    seedAnalysisSelection("peaks", "tool-default");
    expect(useApp.getState().status).toBe("");
  });
});
