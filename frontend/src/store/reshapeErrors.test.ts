// Reshape operations on the real store path: a bound error column follows its column and rows, or is dropped with a note.
import { beforeEach, describe, expect, it } from "vitest";

import { figureSeedErrorBindings } from "../lib/errorRoles";
import type { Dataset } from "../lib/types";
import { commitExtract } from "../components/Stage/worksheet/extractRowsCommit";
import { planExtract } from "../components/Stage/worksheet/extractRows";
import { commitTransformOutput } from "./commitTransformOutput";
import { runUnpivot } from "./pivotRun";
import { sortWorksheetRowsBy } from "./sortRows";
import { useApp } from "./useApp";

// Column order chosen so a binding by position would be wrong after any reshape: B first, then A and its error.
const src: Dataset = {
  id: "a", name: "a.csv",
  data: {
    time: [0, 1, 2, 3], labels: ["B", "A", "A err"], units: ["K", "V", "V"], metadata: {},
    values: [[9, 4, 0.4], [8, 3, 0.3], [7, 2, 0.2], [6, 1, 0.1]],
  },
  errorRoles: [{ channel: 2, target: 1, axis: "y", side: "both" }],
};
const outputs = () => useApp.getState().datasets.filter((d) => d.id !== "a");

beforeEach(() => {
  useApp.setState({
    datasets: [src], activeId: "a", selectedIds: ["a"], macroRecording: false, macroSteps: [],
    analysisResults: [], history: [], future: [], staleDatasets: [], recalcMode: "manual", status: "",
  });
});

describe("reshape operations and a bound error column", () => {
  it("transpose drops the binding (no bar on a column that is no longer an error) and says so", async () => {
    await commitTransformOutput(useApp.getState, { op: "transpose" }, "a");
    const out = outputs()[0]!;
    expect(out.errorRoles).toEqual([]);
    expect(figureSeedErrorBindings(out)).toEqual([]);
    expect(useApp.getState().status).toMatch(/error column not carried \("A err"\)/);
  });

  it("stack drops it too", async () => {
    await commitTransformOutput(useApp.getState, { op: "stack", channels: [0, 1] }, "a");
    expect(outputs()[0]!.errorRoles).toEqual([]);
  });

  it("Stack columns (unpivot) drops it and says so", () => {
    runUnpivot("a", [0, 1], true);
    expect(outputs()[0]!.errorRoles).toEqual([]);
    expect(useApp.getState().status).toMatch(/error column not carried/);
  });

  it("Extract rows keeps the binding on the right channel and the right rows", () => {
    const plan = planExtract(src.data, [1, 3])!;
    commitExtract(src, plan, () => undefined);
    const out = outputs()[0]!;
    expect(out.errorRoles).toEqual([{ channel: 2, target: 1, axis: "y", side: "both" }]);
    expect(out.data.values.map((r) => [r[1], r[2]])).toEqual([[3, 0.3], [1, 0.1]]);
  });

  it("Sort keeps each error beside its own value", () => {
    sortWorksheetRowsBy("a", [{ col: 1, dir: 1 }]);
    const ds = useApp.getState().datasets[0]!;
    expect(ds.data.values.map((r) => [r[1], r[2]])).toEqual([[1, 0.1], [2, 0.2], [3, 0.3], [4, 0.4]]);
    expect(ds.errorRoles).toEqual([{ channel: 2, target: 1, axis: "y", side: "both" }]);
  });
});
