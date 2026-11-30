// Undo and redo of a row insert or delete restore the analysis ranges the operation shifted, in the same single step as
// the sheet and the plot range (bug hunt 27, F1). Through the real store actions.
import { beforeEach, describe, expect, it } from "vitest";

import type { Dataset } from "../lib/types";
import { seedAnalysisSelection, toolSelectionOf, useAnalysisSelection } from "./analysisSelection";
import { resetRangeUndoForTests } from "./rangeUndo";
import { useApp } from "./useApp";

const SHEET = (): Dataset => ({
  id: "d", name: "run.csv",
  data: { time: Array.from({ length: 12 }, (_, i) => i), values: Array.from({ length: 12 }, (_, i) => [i * 2]), labels: ["v"], units: [""], metadata: {} },
});
const peaks = () => toolSelectionOf(useAnalysisSelection.getState(), "peaks")!.items[0].rowRange;
const curvefit = () => toolSelectionOf(useAnalysisSelection.getState(), "curvefit")!.items[0].rowRange;
const plot = () => useApp.getState().rowRange;

beforeEach(() => {
  resetRangeUndoForTests();
  useAnalysisSelection.setState({ toolId: null, selection: null, offeredRanges: {}, parked: {} });
  useApp.setState({ datasets: [SHEET()], workbooks: [], activeId: "d", selectedIds: ["d"], xKey: null, yKeys: [0], namedRanges: [], analysisResults: [], history: [], future: [], status: "", staleDatasets: [], rowRange: { from: 4, to: 6 }, plotWindows: [] });
  seedAnalysisSelection("peaks", "tool-default");
  useAnalysisSelection.getState().updateItem("d", { rowRange: { from: 4, to: 6 } }, "peaks");
  seedAnalysisSelection("curvefit", "tool-default"); // parks peaks
  useAnalysisSelection.getState().updateItem("d", { rowRange: { from: 8, to: 10 } }, "curvefit");
});

describe("undo and redo restore every range a row operation shifted", () => {
  it("delete then undo: the owner's slot, the parked slot and the plot range all come back; redo shifts them again", () => {
    useApp.getState().deleteRows("d", [0, 1]);
    expect([peaks(), curvefit(), plot()]).toEqual([{ from: 2, to: 4 }, { from: 6, to: 8 }, { from: 2, to: 4 }]);
    useApp.getState().undo();
    expect(useApp.getState().datasets[0].data.time.length).toBe(12);
    expect([peaks(), curvefit(), plot()]).toEqual([{ from: 4, to: 6 }, { from: 8, to: 10 }, { from: 4, to: 6 }]);
    useApp.getState().redo();
    expect(useApp.getState().datasets[0].data.time.length).toBe(10);
    expect([peaks(), curvefit(), plot()]).toEqual([{ from: 2, to: 4 }, { from: 6, to: 8 }, { from: 2, to: 4 }]);
  });
  it("insert then undo and redo", () => {
    useApp.getState().insertRows("d", 0, 3);
    expect([peaks(), curvefit()]).toEqual([{ from: 7, to: 9 }, { from: 11, to: 13 }]);
    useApp.getState().undo();
    expect([peaks(), curvefit(), plot()]).toEqual([{ from: 4, to: 6 }, { from: 8, to: 10 }, { from: 4, to: 6 }]);
    useApp.getState().redo();
    expect([peaks(), curvefit(), plot()]).toEqual([{ from: 7, to: 9 }, { from: 11, to: 13 }, { from: 7, to: 9 }]);
  });
  it("a range deleted away comes back with its rows (undo), not as a refusal", () => {
    useApp.getState().deleteRows("d", [4, 5, 6]);
    expect(peaks()?.was).toBeDefined();
    useApp.getState().undo();
    expect(peaks()).toEqual({ from: 4, to: 6 });
  });
  it("two operations undone in order restore each step", () => {
    useApp.getState().deleteRows("d", [0]);
    useApp.getState().deleteRows("d", [0]);
    expect(peaks()).toEqual({ from: 2, to: 4 });
    useApp.getState().undo();
    expect(peaks()).toEqual({ from: 3, to: 5 });
    useApp.getState().undo();
    expect(peaks()).toEqual({ from: 4, to: 6 });
  });
  it("a range typed after the edit on another worksheet is not clobbered by the undo", () => {
    useApp.getState().deleteRows("d", [0, 1]);
    useAnalysisSelection.setState((s) => ({ parked: { ...s.parked, peaks: { ...s.parked.peaks, items: s.parked.peaks.items.map((i) => ({ ...i, datasetId: "other" })) } } }));
    useApp.getState().undo();
    expect(toolSelectionOf(useAnalysisSelection.getState(), "peaks")!.items[0].datasetId).toBe("other");
  });
});
