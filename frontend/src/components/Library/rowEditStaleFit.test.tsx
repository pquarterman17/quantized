// The Library row's "out of date" dot for a fit whose rows were edited. A row edit marks the fit (`staleFits`); that mark is part of
// the undo snapshot now, so it is right across the edit, its Undo and its Redo (it used to stay after Undo although the sheet and the
// fit were back as they were). Through the real store actions and the real Library row.
import { act, render } from "@testing-library/react";
import { beforeEach, describe, expect, it } from "vitest";

import { fitRowXFingerprint } from "../../lib/fitRowFingerprint";
import type { Dataset } from "../../lib/types";
import { useApp } from "../../store/useApp";
import DatasetRow from "./DatasetRow";

const N = 60;
const xs = Array.from({ length: N }, (_, i) => i);
const fitted = Array.from({ length: 30 }, (_, i) => 10 + i);
const SHEET = {
  id: "d", name: "s.csv",
  data: { time: xs, values: xs.map((x) => [3 + 0.5 * x]), labels: ["y"], units: [""], metadata: {} },
  fitSpec: {
    model: "linear", xKey: null, yKey: 0, params: [3, 0.5], rowIds: fitted, sourceRowCount: N, nPoints: 30,
    rowXFingerprint: fitRowXFingerprint(fitted), fitRange: { rows: [10, 39], rowIds: fitted },
  },
} as Dataset;
const props = { active: false, selected: false, showReorder: false, canMoveUp: false, canMoveDown: false, onFilterTag: () => {} };
const dot = () => document.querySelector(".qzk-stale-dot");

beforeEach(() => {
  useApp.setState({
    datasets: [SHEET], workbooks: [], folders: [], activeId: "d", selectedIds: ["d"], analysisResults: [], history: [], future: [],
    staleDatasets: [], staleFits: [], recalcMode: "manual", fitOverlay: null, status: "", rowRange: undefined,
  });
});

describe("the Library's out-of-date mark for a fit across a row edit, Undo and Redo", () => {
  for (const [what, rows] of [["a fitted row", [20]], ["a row outside the fit", [0]]] as const) {
    it(`delete ${what}: the mark appears, Undo clears it, Redo brings it back`, () => {
      render(<DatasetRow dataset={SHEET} {...props} />);
      expect(dot()).toBeNull();
      act(() => useApp.getState().deleteRows("d", [...rows]));
      expect(useApp.getState().staleFits).toEqual(["d"]);
      expect(dot()).toBeInTheDocument();
      act(() => useApp.getState().undo());
      expect(useApp.getState().datasets[0].data.time).toHaveLength(N);
      expect(useApp.getState().staleFits).toEqual([]);
      expect(dot()).toBeNull();
      act(() => useApp.getState().redo());
      expect(useApp.getState().staleFits).toEqual(["d"]);
      expect(dot()).toBeInTheDocument();
    });
  }

  it("a mark that was already there before the edit survives the edit's Undo", () => {
    useApp.setState({ staleFits: ["d"] });
    act(() => useApp.getState().deleteRows("d", [20]));
    act(() => useApp.getState().undo());
    expect(useApp.getState().staleFits).toEqual(["d"]);
  });

  it("a fit on a worksheet DERIVED from the edited one is marked with it, cleared by Undo and marked again by Redo", () => {
    const derived = { ...SHEET, id: "e", name: "derived", derivedFrom: { datasetId: "d" } } as Dataset;
    useApp.setState({ datasets: [SHEET, derived] });
    act(() => useApp.getState().deleteRows("d", [20]));
    expect(useApp.getState().staleFits.sort()).toEqual(["d", "e"]);
    act(() => useApp.getState().undo());
    expect(useApp.getState().staleFits).toEqual([]);
    act(() => useApp.getState().redo());
    expect(useApp.getState().staleFits.sort()).toEqual(["d", "e"]);
  });
});
