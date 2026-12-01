// Pass 24 U1: deleting (or inserting) rows above a saved Curve Fit's rows made the fit follow its data, but the drawn curve
// was dropped (it is row-indexed, and the row edit cleared it). Undo brought it back and redo dropped it again. Through the
// real store actions: the curve stays drawn over the shifted rows, on delete, undo and redo.
import { beforeEach, describe, expect, it } from "vitest";

import { fitRowXFingerprint } from "../lib/fitRowFingerprint";
import type { Dataset } from "../lib/types";
import { SINGLE_X } from "../test/overlayBinding";
import { useApp } from "./useApp";

const N = 60;
const xs = Array.from({ length: N }, (_, i) => i);
const rowsOf = (from: number, to: number) => Array.from({ length: to - from + 1 }, (_, i) => from + i);
const fitted = rowsOf(10, 39);
const line = (x: number) => 3 + 0.5 * x;

function sheet(): Dataset {
  return {
    id: "d", name: "s.csv",
    data: { time: xs, values: xs.map((x) => [line(x)]), labels: ["y"], units: [""], metadata: {} },
    fitSpec: {
      model: "linear", xKey: null, yKey: 0, params: [3, 0.5], rowIds: fitted, sourceRowCount: N, nPoints: 30,
      rowXFingerprint: fitRowXFingerprint(fitted.map((r) => xs[r])), fitRange: { rows: [10, 39], rowIds: fitted },
    },
  } as Dataset;
}
/** The curve the fit drew: the model on the fitted rows only, a gap elsewhere. */
const curve = () => ({ datasetId: "d", binding: SINGLE_X, curveFit: true as const, y: xs.map((x) => (x >= 10 && x <= 39 ? line(x) : null)) });
const shown = () => useApp.getState().fitOverlay;
const drawnX = () => shown()!.y.flatMap((v, row) => (v === null ? [] : [useApp.getState().datasets[0].data.time[row]]));

beforeEach(() => {
  useApp.setState({
    datasets: [sheet()], workbooks: [], activeId: "d", selectedIds: ["d"], xKey: null, yKeys: [0], namedRanges: [], plotWindows: [],
    analysisResults: [], history: [], future: [], status: "", staleDatasets: [], staleFits: [], rowRange: undefined, fitOverlay: curve(),
  });
});

describe("a drawn Curve Fit stays drawn when rows above it are deleted (U1)", () => {
  it("delete above, undo and redo each leave the curve on the same x values with the same y", () => {
    useApp.getState().deleteRows("d", [0, 1, 2, 3, 4]);
    expect(shown()).not.toBeNull();
    expect(shown()!.y).toHaveLength(55);
    expect(shown()!.curveFit).toBe(true);
    expect(drawnX()).toEqual(fitted.map((r) => xs[r])); // x 10..39, now at rows 5..34
    const d = useApp.getState().datasets[0];
    shown()!.y.forEach((v, row) => { if (v !== null) expect(v).toBeCloseTo(line(d.data.time[row]), 12); });

    useApp.getState().undo();
    expect(useApp.getState().datasets[0].data.time).toHaveLength(N);
    expect(shown()!.y).toHaveLength(N);
    expect(drawnX()).toEqual(fitted);

    useApp.getState().redo();
    expect(useApp.getState().datasets[0].data.time).toHaveLength(55);
    expect(shown()!.y).toHaveLength(55);
    expect(drawnX()).toEqual(fitted);
  });

  it("an insert above shifts the curve the other way and leaves the new rows blank", () => {
    useApp.getState().insertRows("d", 0, 3);
    expect(shown()!.y).toHaveLength(63);
    expect(shown()!.y.slice(0, 3)).toEqual([null, null, null]);
    expect(drawnX()).toEqual(fitted);
    useApp.getState().undo();
    expect(shown()!.y).toHaveLength(N);
    expect(drawnX()).toEqual(fitted);
    useApp.getState().redo();
    expect(shown()!.y).toHaveLength(63);
  });

  it("a fitted row deleted inside the fit clears the curve, says why, and undo draws it again (the fit is never replayed on other rows)", () => {
    useApp.getState().deleteRows("d", [20]);
    expect(shown()).toBeNull();
    expect(useApp.getState().status).toBe(
      'Curve Fit curve on "s.csv" cleared: rows it fitted were deleted; fit again to redraw it (undo brings the rows and the curve back)',
    );
    expect(useApp.getState().statusWarn).toBe(useApp.getState().status);
    expect(useApp.getState().datasets[0].fitSpec!.rowIds).toEqual(fitted); // the record is untouched: no silent refit
    useApp.getState().undo();
    expect(useApp.getState().datasets[0].data.time).toHaveLength(N);
    expect(drawnX()).toEqual(fitted);
    useApp.getState().redo();
    expect(shown()).toBeNull();
  });

  it("no reason is given when the curve is kept, when none was drawn, or for a delete outside the fitted rows", () => {
    useApp.getState().deleteRows("d", [0]);
    expect(shown()).not.toBeNull();
    expect(useApp.getState().status).not.toMatch(/cleared/);
    useApp.setState({ fitOverlay: null, status: "" });
    useApp.getState().deleteRows("d", [10]);
    expect(useApp.getState().status).not.toMatch(/Curve Fit curve/);
  });

  it("a curve of another worksheet is left alone, and a fit-less curve is cleared as before", () => {
    const other = { ...curve(), datasetId: "other" };
    useApp.setState({ fitOverlay: other });
    useApp.getState().deleteRows("d", [0]);
    expect(shown()).toBe(other);
    useApp.setState({ fitOverlay: curve(), datasets: [{ ...sheet(), fitSpec: undefined }] });
    useApp.getState().deleteRows("d", [0]);
    expect(shown()).toBeNull();
  });
});
