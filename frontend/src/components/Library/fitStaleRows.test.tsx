// A saved fit is out of date only when something it read changed (lane fit-stale-rows, #1398's "Not done"). A row edit used to
// mark every fit of the sheet, also an edit that touches no row the fit read. Through the real worksheet actions, the real
// Library row (the out-of-date dot) and the real result panel; and each case REFITS the rows the fit now reads (ordinary least
// squares in closed form, independent of the app) and compares with the saved parameters, which proves every "still fresh"
// case gives the same parameters and every "out of date" one does not.
import { act, render, screen } from "@testing-library/react";
import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

import { fitAnalysisResult } from "../../lib/fitAnalysisResultLive";
import { fitRowXFingerprint } from "../../lib/fitRowFingerprint";
import { fitDataForSpec } from "../../lib/fitselection";
import type { Dataset, FitSpec } from "../../lib/types";
import { warmCellEdit } from "../../store/cellEdit";
import { useApp } from "../../store/useApp";
import DatasetRow from "./DatasetRow";

vi.mock("../overlays/ToolWindow", () => ({
  default: ({ title, children }: { title: string; children: React.ReactNode }) => <section aria-label={title}>{children}</section>,
}));
import AnalysisResultPanel from "../workshops/analysisresults/AnalysisResultPanel";

const N = 80;
const xs = Array.from({ length: N }, (_, i) => i);
const ys = xs.map((x) => 3 + 0.5 * x + 0.4 * Math.sin(x * 1.7)); // not exactly linear: the fit is a real least-squares result
const fitted = Array.from({ length: 30 }, (_, i) => 10 + i); // rows 11 to 40 (1-based)

function ols(x: readonly number[], y: readonly number[]): number[] {
  const n = x.length;
  const mx = x.reduce((a, b) => a + b, 0) / n;
  const my = y.reduce((a, b) => a + b, 0) / n;
  const slope = x.reduce((a, v, i) => a + (v - mx) * (y[i]! - my), 0) / x.reduce((a, v) => a + (v - mx) ** 2, 0);
  return [my - slope * mx, slope]; // [intercept, slope]
}
const SAVED = ols(fitted.map((r) => xs[r]!), fitted.map((r) => ys[r]!));
const SPEC: FitSpec = {
  model: "linear", xKey: null, yKey: 0, params: SAVED, rowIds: fitted, sourceRowCount: N, nPoints: 30,
  rowXFingerprint: fitRowXFingerprint(fitted.map((r) => xs[r]!)), fitRange: { rows: [10, 39], rowIds: fitted },
  fittedAt: "2026-12-02T00:00:00Z",
};
const SHEET: Dataset = {
  id: "d", name: "s.csv",
  data: { time: xs, values: ys.map((y) => [y, 7]), labels: ["y", "other"], units: ["", ""], metadata: {} },
  fitSpec: SPEC,
};
const props = { active: false, selected: false, showReorder: false, canMoveUp: false, canMoveDown: false, onFilterTag: () => {} };
const dot = () => document.querySelector(".qzk-stale-dot");
const live = () => useApp.getState().datasets[0]!;
const settle = () => act(async () => { await new Promise((r) => setTimeout(r, 40)); });
/** The parameters a refit of what the saved fit reads NOW would give (null when the replay refuses). */
function refit(): number[] | null {
  const sel = fitDataForSpec(live(), live().fitSpec!, null, null, null);
  return sel ? ols(sel.x, sel.y) : null;
}
const sameAsSaved = (p: number[] | null) => !!p && p.every((v, i) => Math.abs(v - SAVED[i]!) < 1e-9);

beforeAll(async () => { await warmCellEdit(); await import("../../store/fitStaleSettle"); });
beforeEach(() => {
  useApp.setState({
    datasets: [SHEET], workbooks: [], folders: [], activeId: "d", selectedIds: ["d"], history: [], future: [], status: "", rowRange: undefined,
    analysisResults: [fitAnalysisResult(SHEET, SPEC)], openAnalysisResultId: null, staleDatasets: [], staleFits: [], recalcMode: "manual",
    fitOverlay: null, namedRanges: [],
  });
});

function status(): string {
  useApp.setState({ openAnalysisResultId: useApp.getState().analysisResults[0]!.id });
  const view = render(<AnalysisResultPanel />);
  const text = screen.queryByText("Current") ? "Current" : screen.queryByText("Out of date") ? "Out of date" : "other";
  view.unmount();
  return text;
}

type Case = { name: string; edit: () => void; fresh: boolean };
const s = () => useApp.getState();
const cases: Case[] = [
  { name: "edit a cell in row 50", edit: () => s().setCellValue("d", 49, 0, 1234), fresh: true },
  { name: "insert a row at 60", edit: () => s().insertRows("d", 59, 1), fresh: true },
  { name: "insert 3 rows above the fitted rows", edit: () => s().insertRows("d", 2, 3), fresh: true },
  { name: "delete row 5", edit: () => s().deleteRows("d", [4]), fresh: true },
  { name: "edit a cell in a column the fit does not read (row 20)", edit: () => s().setCellValue("d", 19, 1, 99), fresh: true },
  { name: "exclude row 50", edit: () => s().toggleRowExcluded("d", 49), fresh: true },
  { name: "edit a cell in row 20 (a value the fit read)", edit: () => s().setCellValue("d", 19, 0, 99), fresh: false },
  { name: "delete a fitted row", edit: () => s().deleteRows("d", [20]), fresh: false },
  { name: "exclude a fitted row", edit: () => s().toggleRowExcluded("d", 20), fresh: false },
  { name: "edit the X of a fitted row", edit: () => s().setCellValue("d", 20, -1, 20.5), fresh: false },
];

describe("a saved fit across edits outside and inside the rows it read", () => {
  for (const c of cases) {
    it(`${c.name}: ${c.fresh ? "still current, and a refit gives the saved parameters" : "out of date, and a refit differs"}`, async () => {
      render(<DatasetRow dataset={SHEET} {...props} />);
      act(() => c.edit());
      await settle();
      const refitted = refit();
      if (c.fresh) {
        expect(sameAsSaved(refitted)).toBe(true);
        expect(s().staleFits).toEqual([]);
        expect(dot()).toBeNull();
        expect(status()).toBe("Current");
      } else {
        expect(sameAsSaved(refitted)).toBe(false); // null (refused) or different numbers
        expect(s().staleFits).toEqual(["d"]);
        expect(document.querySelector(".qzk-stale-dot")).toBeInTheDocument();
        expect(status()).toBe("Out of date");
      }
    });
  }

  it("undo, redo and a second outside edit keep the fit current; an edit inside afterwards marks it", async () => {
    act(() => s().deleteRows("d", [4]));
    await settle();
    act(() => s().undo());
    await settle();
    expect(s().staleFits).toEqual([]);
    act(() => s().redo());
    await settle();
    expect(s().staleFits).toEqual([]);
    act(() => s().insertRows("d", 59, 2));
    await settle();
    expect(s().staleFits).toEqual([]);
    expect(sameAsSaved(refit())).toBe(true);
    expect(status()).toBe("Current");
    act(() => s().setCellValue("d", 14, 0, -50));
    await settle();
    expect(s().staleFits).toEqual(["d"]);
  });

  it("a fit that was already out of date is not made current by an outside edit", async () => {
    useApp.setState({ staleFits: ["d"] });
    act(() => s().setCellValue("d", 14, 0, -50)); // inside: really stale
    await settle();
    act(() => s().setCellValue("d", 49, 0, 5));
    await settle();
    expect(s().staleFits).toEqual(["d"]);
  });

  it("an earlier state in which the fit was already marked proves nothing: the mark stays", async () => {
    // Out of date for a reason the sheet's own numbers do not show: the same data and the same reads in the history must not
    // clear the mark when it is set again.
    useApp.setState({ staleFits: ["d"] });
    act(() => s().setCellValue("d", 49, 0, 99)); // an edit outside the fitted rows: the history entry carries the mark
    act(() => { useApp.setState({ staleFits: [] }); useApp.setState({ staleFits: ["d"] }); });
    await settle();
    expect(s().staleFits).toEqual(["d"]);
  });

  it("a fit that recorded no rows reads the whole view, so an edit of a value in it marks it (edits it does not read: fitMarkLeftovers.test.tsx)", async () => {
    const whole: FitSpec = { ...SPEC, rowIds: undefined, sourceRowCount: undefined, rowXFingerprint: undefined, fitRange: undefined, nPoints: undefined };
    const sheet = { ...SHEET, fitSpec: whole };
    useApp.setState({ datasets: [sheet], analysisResults: [fitAnalysisResult(sheet, whole)] });
    act(() => s().setCellValue("d", 49, 0, 5));
    await settle();
    expect(s().staleFits).toEqual(["d"]);
  });

  it("a sort and Move rows: the mark follows the refit (never fresh when the refit differs)", async () => {
    const { sortWorksheetRowsBy } = await import("../../store/sortRows");
    const { moveWorksheetRows } = await import("../../store/moveRows");
    act(() => sortWorksheetRowsBy("d", [{ col: -1, dir: -1 }]));
    await settle();
    expect(sameAsSaved(refit())).toBe(false);
    expect(s().staleFits).toEqual(["d"]);
    act(() => s().undo());
    await settle();
    expect(s().staleFits).toEqual([]);
    act(() => { moveWorksheetRows("d", [60], "top"); });
    await settle();
    expect(s().staleFits.length === 0).toBe(sameAsSaved(refit()));
    act(() => { moveWorksheetRows("d", [20], "top"); });
    await settle();
    expect(sameAsSaved(refit())).toBe(false);
    expect(s().staleFits).toEqual(["d"]);
  });

  it("after a .dwk reload (no undo history yet) an edit outside the rows keeps the fit current, one inside marks it", async () => {
    const { parseWorkspace, serializeWorkspace } = await import("../../lib/workspace");
    s().loadWorkspace(parseWorkspace(serializeWorkspace({ ...s() })));
    useApp.setState({ recalcMode: "manual" });
    expect(s().history).toEqual([]);
    expect(s().staleFits).toEqual([]);
    act(() => s().setCellValue("d", 49, 0, 1234));
    await settle();
    expect(s().staleFits).toEqual([]);
    expect(sameAsSaved(refit())).toBe(true);
    act(() => s().setCellValue("d", 15, 0, 1234));
    await settle();
    expect(s().staleFits).toEqual(["d"]);
  });

  it("a fit on a worksheet derived from the edited one stays marked until the sheet is re-derived (fitMarkLeftovers.test.tsx settles it then); the edited sheet's own fit clears", async () => {
    const derived: Dataset = { ...SHEET, id: "e", name: "derived", derivedFrom: { datasetId: "d", pipeline: "copy" } };
    useApp.setState({ datasets: [SHEET, derived], analysisResults: [fitAnalysisResult(SHEET, SPEC), fitAnalysisResult(derived, SPEC)] });
    act(() => s().setCellValue("d", 49, 0, 1234));
    await settle();
    expect(s().staleFits).toEqual(["e"]);
  });

  it("a saved result with no source claim cannot prove anything: the mark stays", async () => {
    const r = { ...s().analysisResults[0]!, sourceFingerprint: undefined };
    useApp.setState({ analysisResults: [r] });
    act(() => s().setCellValue("d", 49, 0, 5));
    await settle();
    expect(s().staleFits).toEqual(["d"]);
  });
});
