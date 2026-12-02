// A display (`full`) Curve Fit curve of a large fit indexes the fit's own rows, so a row edit cannot move it with them. It used to
// vanish with no reason. Through the real store actions: it clears (never replayed on other rows), the status says why on both a delete
// of a fitted row and an edit that spares them, the saved fit record is untouched, undo draws the curve again and redo clears it.
import { beforeEach, describe, expect, it } from "vitest";

import { fitRowXFingerprint } from "../lib/fitRowFingerprint";
import type { FitOverlay } from "../lib/fitTypes";
import type { Dataset } from "../lib/types";
import { SINGLE_X } from "../test/overlayBinding";
import { useApp } from "./useApp";

const N = 60;
const xs = Array.from({ length: N }, (_, i) => i);
const fitted = Array.from({ length: 30 }, (_, i) => 10 + i);
const line = (x: number) => 3 + 0.5 * x;

const sheet = (): Dataset => ({
  id: "d", name: "big.csv",
  data: { time: xs, values: xs.map((x) => [line(x)]), labels: ["y"], units: [""], metadata: {} },
  fitSpec: {
    model: "linear", xKey: null, yKey: 0, params: [3, 0.5], rowIds: fitted, sourceRowCount: N, nPoints: 30,
    rowXFingerprint: fitRowXFingerprint(fitted), fitRange: { rows: [10, 39], rowIds: fitted },
  },
} as Dataset);
/** A display curve: the model only at its display rows, `undefined` between them (drawn across), a gap (null) elsewhere. */
const display = (): FitOverlay => ({
  datasetId: "d", binding: SINGLE_X, curveFit: true,
  y: xs.map((x) => (x < 10 || x > 39 ? null : x % 5 === 0 ? line(x) : (undefined as unknown as number))),
  full: { resultId: null, model: "linear", params: [3, 0.5], rows: fitted, x: fitted },
});
const shown = () => useApp.getState().fitOverlay;
const status = () => useApp.getState().status;

beforeEach(() => {
  useApp.setState({
    datasets: [sheet()], workbooks: [], activeId: "d", selectedIds: ["d"], xKey: null, yKeys: [0], namedRanges: [], plotWindows: [],
    analysisResults: [], history: [], future: [], status: "", statusWarn: "", staleDatasets: [], staleFits: [], rowRange: undefined, fitOverlay: display(),
  });
});

describe("a display Curve Fit curve across a row edit", () => {
  it("a fitted row deleted: the curve clears, the status says why, the record is untouched, undo draws it, redo clears it", () => {
    const before = display();
    useApp.setState({ fitOverlay: before });
    useApp.getState().deleteRows("d", [20]);
    expect(shown()).toBeNull();
    expect(status()).toBe('Curve Fit curve on "big.csv" cleared: rows it fitted were deleted; fit again to redraw it (undo brings the rows and the curve back)');
    expect(useApp.getState().statusWarn).toBe(status());
    expect(useApp.getState().datasets[0].fitSpec!.rowIds).toEqual(fitted); // no silent refit: the record is as it was
    useApp.getState().undo();
    expect(useApp.getState().datasets[0].data.time).toHaveLength(N);
    expect(shown()).toBe(before);
    useApp.getState().redo();
    expect(shown()).toBeNull();
  });

  it("an insert above: the display curve cannot follow, says so, and undo draws it again", () => {
    const before = display();
    useApp.setState({ fitOverlay: before });
    useApp.getState().insertRows("d", 0, 3);
    expect(shown()).toBeNull();
    expect(status()).toMatch(/cleared: its display points were indexed by rows that just moved/);
    expect(useApp.getState().datasets[0].fitSpec!.rowIds).toEqual(fitted.map((row) => row + 3)); // the SAVED fit followed its rows
    useApp.getState().undo();
    expect(shown()).toBe(before);
  });

  it("a delete outside the fitted rows says the same, and undo and redo bring the curve back and take it away", () => {
    const before = display();
    useApp.setState({ fitOverlay: before });
    useApp.getState().deleteRows("d", [0]);
    expect(shown()).toBeNull();
    expect(status()).toMatch(/display points were indexed by rows that just moved/);
    useApp.getState().undo();
    expect(shown()).toBe(before);
    useApp.getState().redo();
    expect(shown()).toBeNull();
  });

  it("says nothing when no curve is drawn, and leaves a curve of another worksheet alone", () => {
    useApp.setState({ fitOverlay: null });
    useApp.getState().deleteRows("d", [20]);
    expect(status()).not.toMatch(/Curve Fit curve/);
    useApp.getState().undo();
    const other = { ...display(), datasetId: "other" };
    useApp.setState({ fitOverlay: other, status: "" });
    useApp.getState().deleteRows("d", [20]);
    expect(shown()).toBe(other);
    expect(status()).not.toMatch(/Curve Fit curve/);
  });
});
