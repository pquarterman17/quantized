// What the plot menu's picks do to the real store (review of GUI 3.3).

import { beforeEach, describe, expect, it } from "vitest";

import { useAnalysisSelection } from "../../store/analysisSelection";
import { useApp } from "../../store/useApp";
import { editAxis, fitCurve, removeCurve } from "./plotMenuRun";

const ds = (id: string) => ({ id, name: id, data: { time: [0, 1], values: [[1, 2], [3, 4]], labels: ["A", "B"], units: ["", ""], metadata: {} } });

beforeEach(() => {
  useApp.setState({
    datasets: [ds("a"), ds("b"), ds("c")], activeId: "a", selectedIds: [], xKey: null, yKeys: null, y2Keys: [1], y2Fmt: null,
    yFmt: { mode: "auto", digits: 2 }, hiddenChannels: [], history: [], future: [],
  });
});

describe("editAxis", () => {
  it("changes the right axis although it was inheriting Y's format", () => {
    editAxis(useApp.getState, "y2", (d) => ({ ...d, mode: "sci" }));
    expect(useApp.getState().y2Fmt?.mode).toBe("sci");
    expect(useApp.getState().yFmt.mode).toBe("auto");
    editAxis(useApp.getState, "y2", (d) => ({ ...d, reverse: true }));
    expect(useApp.getState().y2Fmt?.reverse).toBe(true);
    expect(useApp.getState().history).toHaveLength(2);
  });
});

describe("fitCurve", () => {
  it("fits the plotted dataset's curve even when other datasets are selected in the Library", () => {
    useApp.setState({ selectedIds: ["b", "c"], selection: { datasetId: "a", rows: [1] } });
    fitCurve(useApp.getState, "a", 1);
    const items = useAnalysisSelection.getState().selection?.items;
    expect(items?.map((i) => [i.datasetId, i.yKeys])).toEqual([["a", [1]]]);
    expect(items?.[0]?.rowIds).toBeNull(); // brushed rows are never applied on their own
    expect(useApp.getState().curveFitOpen).toBe(true);
  });
});

describe("removeCurve", () => {
  it("takes a right-axis curve off in one undo step, and Undo restores its side", () => {
    removeCurve(useApp.getState, 1, [0, 1]);
    expect(useApp.getState().yKeys).toEqual([0]);
    expect(useApp.getState().y2Keys).toBeNull();
    expect(useApp.getState().history).toHaveLength(1);
    useApp.getState().undo();
    expect(useApp.getState().y2Keys).toEqual([1]);
  });
});
