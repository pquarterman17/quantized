// The fit-mark leftovers of #1418. A saved fit is out of date only when something it reads changed. Two classes were marked by
// EVERY row edit: a fit that recorded no rows, and a fit on a derived or background-corrected sheet. Through the real worksheet
// actions, the real Library row (the out-of-date dot), the real result panel and the real recalculation pass; each case
// REFITS what the fit reads now (ordinary least squares in closed form, independent of the app) and compares it with the
// saved parameters, so every "current" case is one a refit would reproduce and every "out of date" one is not.
import { act, render, screen } from "@testing-library/react";
import { beforeAll, describe, expect, it, vi } from "vitest";

import { fitAnalysisResult } from "../../lib/fitAnalysisResultLive";
import { fitRowXFingerprint } from "../../lib/fitRowFingerprint";
import { fitDataForSpec } from "../../lib/fitselection";
import type { Dataset, DataStruct, FitSpec } from "../../lib/types";
import { warmCellEdit } from "../../store/cellEdit";
import { useApp } from "../../store/useApp";
import DatasetRow from "./DatasetRow";

vi.mock("../overlays/ToolWindow", () => ({
  default: ({ title, children }: { title: string; children: React.ReactNode }) => <section aria-label={title}>{children}</section>,
}));
// The corrections route: a background is subtracted from column 0 row by row; with no background the table is returned as is.
vi.mock("../../lib/api", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../../lib/api")>()),
  applyCorrections: vi.fn(async (req: { dataset: DataStruct; bg_dataset?: DataStruct }) => {
    const bg = req.bg_dataset;
    if (!bg) return req.dataset;
    return { ...req.dataset, values: req.dataset.values.map((r, i) => [r[0]! - (bg.values[i]?.[0] ?? 0), ...r.slice(1)]) };
  }),
}));
import AnalysisResultPanel from "../workshops/analysisresults/AnalysisResultPanel";

const N = 80;
const xs = Array.from({ length: N }, (_, i) => i);
const ys = xs.map((x) => 3 + 0.5 * x + 0.4 * Math.sin(x * 1.7)); // not exactly linear: the fit is a real least-squares result
const bgs = xs.map((x) => 0.01 * x);
const fitted = Array.from({ length: 30 }, (_, i) => 10 + i); // rows 11 to 40 (1-based)

function ols(x: readonly number[], y: readonly number[]): number[] {
  const n = x.length;
  const mx = x.reduce((a, b) => a + b, 0) / n;
  const my = y.reduce((a, b) => a + b, 0) / n;
  const slope = x.reduce((a, v, i) => a + (v - mx) * (y[i]! - my), 0) / x.reduce((a, v) => a + (v - mx) ** 2, 0);
  return [my - slope * mx, slope];
}
const table = (col0: number[]): DataStruct => ({ time: xs, values: col0.map((y) => [y, 7]), labels: ["y", "other"], units: ["", ""], metadata: {} });
const withFit = (d: Dataset, spec: FitSpec): Dataset => ({ ...d, fitSpec: spec });
const rowsSpec = (params: number[]): FitSpec => ({
  model: "linear", xKey: null, yKey: 0, params, rowIds: fitted, sourceRowCount: N, nPoints: 30,
  rowXFingerprint: fitRowXFingerprint(fitted.map((r) => xs[r]!)), fitRange: { rows: [10, 39], rowIds: fitted },
  fittedAt: "2026-12-02T00:00:00Z",
});
/** A fit that recorded NO rows: the whole view, inside the X window it recorded (or the whole data with no window). */
const wholeSpec = (params: number[], range?: [number, number]): FitSpec => ({
  model: "linear", xKey: null, yKey: 0, params, ...(range ? { range } : {}), fittedAt: "2026-12-02T00:00:00Z",
});

const props = { active: false, selected: false, showReorder: false, canMoveUp: false, canMoveDown: false, onFilterTag: () => {} };
const dot = () => document.querySelector(".qzk-stale-dot");
const s = () => useApp.getState();
const live = (id: string) => s().datasets.find((d) => d.id === id)!;
const settle = () => act(async () => { await new Promise((r) => setTimeout(r, 40)); });
/** The parameters a refit of what the saved fit of `id` reads NOW would give (null when the replay refuses). */
function refit(id: string): number[] | null {
  const sel = fitDataForSpec(live(id), live(id).fitSpec!, null, null, null);
  if (!sel) return null;
  const keep = sel.x.map((_, i) => i).filter((i) => Number.isFinite(sel.x[i]) && Number.isFinite(sel.y[i])); // the fit drops gap rows
  return ols(keep.map((i) => sel.x[i]!), keep.map((i) => sel.y[i]!));
}
const same = (p: number[] | null, saved: number[]) => !!p && p.every((v, i) => Math.abs(v - saved[i]!) < 1e-9);

beforeAll(async () => { await warmCellEdit(); await import("../../store/fitStaleSettle"); });

function load(datasets: Dataset[]): void {
  useApp.setState({
    datasets, workbooks: [], folders: [], activeId: datasets[0]!.id, selectedIds: [datasets[0]!.id], history: [], future: [], status: "",
    rowRange: undefined, analysisResults: datasets.filter((d) => d.fitSpec).map((d) => fitAnalysisResult(d, d.fitSpec!)),
    openAnalysisResultId: null, staleDatasets: [], staleFits: [], recalcMode: "manual", fitOverlay: null, namedRanges: [],
  });
}
function status(): string {
  useApp.setState({ openAnalysisResultId: s().analysisResults[0]!.id });
  const view = render(<AnalysisResultPanel />);
  const text = screen.queryByText("Current") ? "Current" : screen.queryByText("Out of date") ? "Out of date" : "other";
  view.unmount();
  return text;
}
const recompute = async () => {
  const { recomputeStaleDatasets } = await import("../../store/recalcDatasets");
  await act(async () => { await recomputeStaleDatasets(useApp.setState, useApp.getState); });
};

// ── (a) a fit that recorded no rows ────────────────────────────────────────────────────────────────────────────────────────
describe("a fit that recorded no rows", () => {
  const WINDOW: [number, number] = [10, 39];
  const inWindow = xs.filter((x) => x >= WINDOW[0] && x <= WINDOW[1]);
  const PARAMS_WINDOW = ols(inWindow, inWindow.map((x) => ys[x]!));
  const PARAMS_ALL = ols(xs, ys);
  const base = (spec: FitSpec): Dataset => withFit({ id: "d", name: "s.csv", data: table(ys) }, spec);

  type Case = { name: string; edit: () => void; fresh: boolean; windowed: boolean };
  const cases: Case[] = [
    { name: "edit a cell in a column the fit does not read", edit: () => s().setCellValue("d", 19, 1, 99), fresh: true, windowed: false },
    { name: "insert a blank row", edit: () => s().insertRows("d", 59, 1), fresh: true, windowed: false },
    { name: "edit a Y in the whole view", edit: () => s().setCellValue("d", 49, 0, 1234), fresh: false, windowed: false },
    { name: "exclude a row of the whole view", edit: () => s().toggleRowExcluded("d", 49), fresh: false, windowed: false },
    { name: "delete a row of the whole view", edit: () => s().deleteRows("d", [4]), fresh: false, windowed: false },
    { name: "windowed: edit a Y outside the recorded X window", edit: () => s().setCellValue("d", 49, 0, 1234), fresh: true, windowed: true },
    { name: "windowed: exclude a row outside the window", edit: () => s().toggleRowExcluded("d", 49), fresh: true, windowed: true },
    { name: "windowed: delete a row outside the window", edit: () => s().deleteRows("d", [4]), fresh: true, windowed: true },
    { name: "windowed: edit a Y inside the window", edit: () => s().setCellValue("d", 19, 0, 99), fresh: false, windowed: true },
    { name: "windowed: move an X from outside into the window", edit: () => s().setCellValue("d", 60, -1, 25.5), fresh: false, windowed: true },
    { name: "windowed: exclude a row inside the window", edit: () => s().toggleRowExcluded("d", 20), fresh: false, windowed: true },
  ];
  for (const c of cases) {
    it(`${c.name}: ${c.fresh ? "still current, and a refit gives the saved parameters" : "out of date, and a refit differs"}`, async () => {
      const saved = c.windowed ? PARAMS_WINDOW : PARAMS_ALL;
      load([base(wholeSpec(saved, c.windowed ? WINDOW : undefined))]);
      render(<DatasetRow dataset={live("d")} {...props} />);
      act(() => c.edit());
      await settle();
      if (c.fresh) {
        expect(same(refit("d"), saved)).toBe(true);
        expect(s().staleFits).toEqual([]);
        expect(dot()).toBeNull();
        expect(status()).toBe("Current");
      } else {
        expect(same(refit("d"), saved)).toBe(false);
        expect(s().staleFits).toEqual(["d"]);
        expect(dot()).toBeInTheDocument();
        expect(status()).toBe("Out of date");
      }
    });
  }

  it("undo and redo keep the marks of the state they restore", async () => {
    load([base(wholeSpec(PARAMS_WINDOW, WINDOW))]);
    act(() => s().setCellValue("d", 49, 0, 1234));
    await settle();
    expect(s().staleFits).toEqual([]);
    act(() => s().undo());
    await settle();
    expect(s().staleFits).toEqual([]);
    act(() => s().redo());
    await settle();
    expect(s().staleFits).toEqual([]);
    act(() => s().setCellValue("d", 19, 0, 99));
    await settle();
    expect(s().staleFits).toEqual(["d"]);
    act(() => s().undo());
    await settle();
    expect(s().staleFits).toEqual([]);
  });

  it("an older saved file (no rows recorded) behaves the same after a reload", async () => {
    const { parseWorkspace, serializeWorkspace } = await import("../../lib/workspace");
    load([base(wholeSpec(PARAMS_WINDOW, WINDOW))]);
    s().loadWorkspace(parseWorkspace(serializeWorkspace({ ...s() })));
    useApp.setState({ recalcMode: "manual" });
    expect(s().staleFits).toEqual([]);
    act(() => s().setCellValue("d", 49, 0, 1234));
    await settle();
    expect(s().staleFits).toEqual([]);
    act(() => s().setCellValue("d", 15, 0, 1234));
    await settle();
    expect(s().staleFits).toEqual(["d"]);
  });

  it("a recipe with no channels (it reads the live graph selection) cannot be proven: every edit keeps the mark", async () => {
    const legacy: FitSpec = { model: "linear", params: PARAMS_ALL, fittedAt: "2026-12-02T00:00:00Z" };
    load([base(legacy)]);
    act(() => s().setCellValue("d", 19, 1, 99));
    await settle();
    expect(s().staleFits).toEqual(["d"]);
  });
});

// ── (b) a fit on a derived or a background-corrected sheet ────────────────────────────────────────────────────────────────
describe("a fit on a sheet that is re-derived from another", () => {
  const SAVED = ols(fitted.map((r) => xs[r]!), fitted.map((r) => ys[r]!));
  const source = (): Dataset => ({ id: "d", name: "src.csv", data: table(ys) });
  const derived = (): Dataset => withFit({
    id: "e", name: "derived", data: table(ys), raw: table(ys), corrections: {}, derivedFrom: { datasetId: "d", pipeline: "copy" },
  }, rowsSpec(SAVED));
  const background = (): Dataset => ({ id: "b", name: "bg.csv", data: table(bgs) });
  // The corrected sheet's own table is raw minus the background, which is what the (mocked) route returns.
  const corrected = (): Dataset => withFit({
    id: "c", name: "corrected", data: table(ys.map((y, i) => y - bgs[i]!)), raw: table(ys), corrections: {}, bgRef: { datasetId: "b", interp: "linear" },
  }, rowsSpec(ols(fitted.map((r) => xs[r]!), fitted.map((r) => ys[r]! - bgs[r]!))));

  it("derived: an edit of the source marks the fit while the sheet waits, and the recalculation takes it off when no row it read moved", async () => {
    load([source(), derived()]);
    render(<DatasetRow dataset={live("e")} {...props} />);
    act(() => s().setCellValue("d", 49, 0, 1234)); // a row the fit does not read
    await settle();
    expect(s().staleFits).toEqual(["e"]); // the sheet is not re-derived yet: nothing proves the rows
    expect(s().staleDatasets).toContain("e");
    await recompute();
    await settle();
    expect(live("e").data.values[49]![0]).toBe(1234); // the sheet really was rebuilt from the edited source
    expect(same(refit("e"), SAVED)).toBe(true);
    expect(s().staleFits).toEqual([]);
    expect(dot()).toBeNull();
  });

  it("derived: an edit of a row the fit read keeps the mark through the recalculation", async () => {
    load([source(), derived()]);
    act(() => s().setCellValue("d", 19, 0, 99));
    await settle();
    await recompute();
    await settle();
    expect(same(refit("e"), SAVED)).toBe(false);
    expect(s().staleFits).toEqual(["e"]);
  });

  it("derived: undo of the edit leaves the fit current", async () => {
    load([source(), derived()]);
    act(() => s().setCellValue("d", 19, 0, 99));
    await settle();
    await recompute();
    act(() => s().undo());
    await settle();
    expect(s().staleFits).toEqual([]);
  });

  it("background-corrected: a background row outside the fit's rows leaves the fit current after the recalculation", async () => {
    load([background(), corrected()]);
    const saved = live("c").fitSpec!.params!;
    act(() => s().setCellValue("b", 60, 0, 5));
    await settle();
    expect(s().staleFits).toEqual(["c"]);
    await recompute();
    await settle();
    expect(live("c").data.values[60]![0]).toBeCloseTo(ys[60]! - 5, 9); // rebuilt against the edited background
    expect(same(refit("c"), saved as number[])).toBe(true);
    expect(s().staleFits).toEqual([]);
  });

  it("background-corrected: a background row the fit read keeps the mark", async () => {
    load([background(), corrected()]);
    const saved = live("c").fitSpec!.params!;
    act(() => s().setCellValue("b", 20, 0, 5));
    await settle();
    await recompute();
    await settle();
    expect(same(refit("c"), saved as number[])).toBe(false);
    expect(s().staleFits).toEqual(["c"]);
  });

  it("a sheet whose re-derivation failed keeps the mark", async () => {
    load([source(), derived()]);
    const api = await import("../../lib/api");
    vi.mocked(api.applyCorrections).mockRejectedValueOnce(new Error("backend down"));
    act(() => s().setCellValue("d", 49, 0, 1234));
    await settle();
    await recompute();
    expect(s().staleFits).toEqual(["e"]);
  });
});
