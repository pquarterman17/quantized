// Step 2 of the per-panel settings (docs/panels_own_contract.md, sections 3 to 5), through the real store: "Apply to" this panel, row,
// column or all panels; "Reset all panels"; one curve's look and name and one panel's legend over the import, keyed by the curve's own
// channel (a removed, inserted or moved column carries it); two pages of one project over the same sheet; a number the popup shows
// rounded is never written back.
import { beforeEach, describe, expect, it } from "vitest";

import { axisDraft } from "../lib/axisDialogModel";
import { remapChannel } from "../lib/channelRemap";
import { spatialComposition, spatialPanelsOf } from "../lib/composition";
import { commitPanelAxes, type PanelAxisDrafts } from "../lib/panelAxisCommit";
import { commitPanelCurve, commitPanelLegend } from "../lib/panelCurveCommit";
import { panelContext } from "../lib/panelScope";
import { ownPanelView } from "../lib/panelViews";
import { remapPanelViews } from "../lib/styleChannelRemap";
import { panelRangeKey, windowSpatialSheets } from "../lib/panelRowRanges";
import type { Dataset } from "../lib/types";
import { columnRemovalRefsPatch } from "./columnRemovalRefs";
import { dropStalePanelViews, resetAllPanelViews } from "./panelViewSet";
import { useApp } from "./useApp";
import { defaultPlotView } from "../lib/plotview";
import { mainWindow } from "./windowDefaults";
import { plotWindowView, syncPlotWindow } from "./windowDocuments";

const sheet = (id: string): Dataset => ({
  id, name: `${id}.csv`,
  data: { time: [1, 2, 3, 4], values: [[1, 5], [2, 6], [3, 7], [4, 8]], labels: ["v", "w"], units: ["V", "V"], metadata: {} },
});
// a 2 x 2 page, every panel with an X range of its own (nothing shares an axis), a curve style and a legend text of the import
const mk = (fig: string, row: number, col: number, extra = {}) => ({
  datasetId: "d", xKey: null, yKeys: [0, 1], xLim: [1, 10 + row * 2 + col] as [number, number], yLim: [2, 20] as [number, number], xLog: false, yLog: false, row, col,
  sourceFigureIds: [fig], seriesStyles: { 0: { color: "#112233", width: 2 } }, seriesLabels: { 0: "first", 1: "second" }, ...extra,
});
const page = (p: string) => [mk(`${p}-00`, 0, 0), mk(`${p}-01`, 0, 1), mk(`${p}-10`, 1, 0), mk(`${p}-11`, 1, 1)];
const A = page("a");
const keys = (ps: ReturnType<typeof page>) => ps.map((p, i) => panelRangeKey(p, i));
const held = () => useApp.getState().panelViews;
const ctx = (key: string) => panelContext(useApp.getState(), key)!;
const ydraft = (key: string, edit: Record<string, unknown>): PanelAxisDrafts => ({ y: { ...axisDraft(ctx(key).view, "y"), ...edit } });
const show = (ps = A) => useApp.setState({ composition: spatialComposition(ps) });

beforeEach(() => {
  useApp.setState(useApp.getInitialState(), true);
  useApp.setState({
    datasets: [sheet("d")], activeId: "d", history: [], future: [], status: "", composition: spatialComposition(A),
    originFigures: ["a", "b"].flatMap((p) => ["00", "01", "10", "11"].map((n) => ({ id: `${p}-${n}` }))) as never,
  });
});

describe("Apply to this row, column and all panels", () => {
  const [k00, k01, k10, k11] = keys(A);
  const set = (to: "panel" | "row" | "col" | "all") => commitPanelAxes(k00, ydraft(k00, { from: "5", to: "9", title: "S" }), ctx(k00).grid, to);

  it("this panel is the default; a row, a column and all panels take what was changed, nothing else", () => {
    set("panel");
    expect(Object.keys(held()!)).toEqual([k00]);
    useApp.setState({ panelViews: undefined });
    set("row");
    expect(Object.keys(held()!).sort()).toEqual([k00, k01].sort());
    useApp.setState({ panelViews: undefined });
    set("col");
    expect(Object.keys(held()!).sort()).toEqual([k00, k10].sort());
    useApp.setState({ panelViews: undefined });
    set("all");
    expect(Object.keys(held()!).sort()).toEqual([k00, k01, k10, k11].sort());
    expect(held()![k11]).toEqual({ yLim: [5, 9], yAxisLabel: "S" }); // only the changed fields: its X range stays the import's
    expect(ctx(k11).shown.xLim).toEqual(A[3].xLim);
  });

  it("is one undo step, and the target keeps nothing a value equal to its own import would be", () => {
    useApp.setState({ composition: spatialComposition([A[0], { ...A[1], yLim: [5, 9] as [number, number] }, A[2], A[3]]) });
    set("row");
    expect(held()![k01]).toEqual({ yAxisLabel: "S" }); // its import already has [5, 9]: no override of it
    expect(useApp.getState().history).toHaveLength(1);
    expect(useApp.getState().status).toMatch(/set on 2 panels/);
    useApp.getState().undo();
    expect(held()).toBeUndefined();
  });

  it("an inset takes only this panel, and a statistics panel is never a target", () => {
    show([A[0], { ...A[1], inset: { parent: 0 } } as never, { ...A[2], stat: { picks: {} } } as never, A[3]]);
    set("all");
    expect(Object.keys(held()!).sort()).toEqual([k00, k11].sort());
  });

  it("Reset all panels clears every panel in one undo step", () => {
    set("all");
    expect(resetAllPanelViews()).toBe(4);
    expect(held()).toBeUndefined();
    useApp.getState().undo();
    expect(Object.keys(held()!)).toHaveLength(4);
    expect(resetAllPanelViews()).toBe(4);
    expect(resetAllPanelViews()).toBe(0);
  });
});

describe("a number the popup shows rounded", () => {
  it("is never written back: editing From alone leaves To as the import's own number", () => {
    const odd = mk("a-00", 0, 0, { xLim: [0, 0.15500000000000003] });
    show([odd, A[1], A[2], A[3]]);
    const k = panelRangeKey(odd, 0);
    expect(axisDraft(ctx(k).view, "x").to).toBe("0.155");
    const x = (edit: Record<string, unknown>): PanelAxisDrafts => ({ x: { ...axisDraft(ctx(k).view, "x"), ...edit } });
    commitPanelAxes(k, x({ from: "0" }), ctx(k).grid); // retyped, not changed
    expect(held()).toBeUndefined();
    commitPanelAxes(k, x({ from: "0.01" }), ctx(k).grid);
    expect(held()![k].xLim).toEqual([0.01, 0.15500000000000003]);
  });
});

describe("one curve and one legend of a panel", () => {
  const [k00] = keys(A);

  it("writes only the keys changed, a key back at the import's value leaves, a cleared one is a null", () => {
    expect(commitPanelCurve(k00, 0, { color: "#ff0000", width: 2, marker: true }, "first")).toEqual({ ok: true });
    expect(held()![k00].seriesStyles).toEqual({ 0: { color: "#ff0000", marker: true } });
    expect(ctx(k00).shown.seriesStyles![0]).toEqual({ color: "#ff0000", width: 2, marker: true });
    commitPanelCurve(k00, 0, { color: "#112233", width: 2, marker: true }, "first"); // colour back
    expect(held()![k00].seriesStyles).toEqual({ 0: { marker: true } });
    commitPanelCurve(k00, 0, { color: "#112233", marker: true }, "first"); // the import's width cleared
    expect(held()![k00].seriesStyles).toEqual({ 0: { marker: true, width: null } });
    expect(ctx(k00).shown.seriesStyles![0]).toEqual({ color: "#112233", marker: true });
    commitPanelCurve(k00, 0, { color: "#112233", width: 2 }, "first");
    expect(held()).toBeUndefined();
  });

  it("the name is the legend text of that curve; the import's own text leaves no override; one undo step", () => {
    commitPanelCurve(k00, 1, {}, "mine");
    expect(held()![k00].seriesLabels).toEqual({ 1: "mine" });
    expect(ctx(k00).shown.seriesLabels).toEqual({ 0: "first", 1: "mine" });
    commitPanelCurve(k00, 1, {}, "second");
    expect(held()).toBeUndefined();
    expect(useApp.getState().history).toHaveLength(2);
    commitPanelCurve(k00, 1, {}, "mine");
    useApp.getState().undo();
    expect(held()).toBeUndefined();
  });

  it("the legend popup: hide this panel's legend, its title and its rows", () => {
    expect(commitPanelLegend(k00, false, "Spin", { 0: "up", 1: "second" })).toEqual({ ok: true });
    expect(held()![k00]).toEqual({ showLegend: false, legendTitle: "Spin", seriesLabels: { 0: "up" } });
    const shown = ctx(k00).shown;
    expect([shown.showLegend, shown.legendTitle, shown.seriesLabels]).toEqual([false, "Spin", { 0: "up", 1: "second" }]);
    commitPanelLegend(k00, true, "", { 0: "first", 1: "second" });
    expect(held()).toBeUndefined();
  });

  it("a stored curve is validated where it is read: an unknown key, a bad value and a column-naming key are dropped", () => {
    useApp.setState({ panelViews: { [k00]: { seriesStyles: { 0: { color: "#abc", colorBy: 3, sizeBy: 1, markerEvery: 2.5, width: 3, bogus: 1 } }, seriesLabels: { 0: 5, 1: "ok", x: "no" } } } as never });
    expect(ownPanelView(held(), k00)).toEqual({ seriesStyles: { 0: { color: "#abc", width: 3 } }, seriesLabels: { 1: "ok" } });
  });

  it("follows its column: removed, inserted and moved columns of the panel's sheet", () => {
    commitPanelCurve(k00, 1, { color: "#ff0000" }, "mine");
    const views = held()!;
    const at = (shift: Parameters<typeof remapChannel>[1]) => remapPanelViews(views, "d", (c: number) => remapChannel(c, shift))?.[k00];
    expect(at({ inserted: 0 })?.seriesStyles).toEqual({ 2: { color: "#ff0000" } });
    expect(at({ inserted: 0 })?.seriesLabels).toEqual({ 2: "mine" });
    expect(at(0)?.seriesStyles).toEqual({ 0: { color: "#ff0000" } }); // column 0 removed: channel 1 is now 0
    expect(at(1)?.seriesStyles).toBeUndefined(); // the curve's own column removed: its override goes
    expect(at({ from: 1, to: 0 })?.seriesStyles).toEqual({ 0: { color: "#ff0000" } });
    expect(remapPanelViews(views, "other", (c: number) => c)).toBe(views); // another sheet's panels are not touched
  });
});

describe("the store's column shift", () => {
  it("carries a panel's curve override in the live view, and in another window's saved view", () => {
    const [k] = keys(A);
    commitPanelCurve(k, 1, { color: "#ff0000" }, "mine");
    const s0 = useApp.getState();
    const other = { ...syncPlotWindow(mainWindow("d", "w2"), { ...defaultPlotView(), panelViews: s0.panelViews }), id: "w2" };
    useApp.setState({ plotWindows: [...s0.plotWindows, other] });
    const s = useApp.getState();
    const patch = columnRemovalRefsPatch(s, "d", 0, s.datasets);
    expect(patch.panelViews?.[k].seriesStyles).toEqual({ 0: { color: "#ff0000" } }); // column 0 removed: channel 1 is now 0
    expect(plotWindowView(patch.plotWindows!.find((w) => w.id === "w2")!).panelViews?.[k].seriesLabels).toEqual({ 0: "mine" });
    expect(columnRemovalRefsPatch(s, "elsewhere", 0, s.datasets).panelViews).toBeUndefined(); // another sheet: nothing moves
  });
});

describe("two pages of one project over the same sheet", () => {
  const B = page("b");
  const [a00] = keys(A);
  const [b00] = keys(B);

  it("each keeps its own views; the one not shown stays and applies again when it returns", () => {
    commitPanelAxes(a00, ydraft(a00, { from: "5", to: "9" }), ctx(a00).grid);
    show(B);
    expect(panelContext(useApp.getState(), a00)).toBeNull(); // not on this page
    commitPanelAxes(b00, ydraft(b00, { from: "1", to: "3" }), ctx(b00).grid);
    dropStalePanelViews(spatialPanelsOf(useApp.getState().composition)!);
    expect(Object.keys(held()!).sort()).toEqual([a00, b00].sort());
    const shownB = spatialPanelsOf(windowSpatialSheets(useApp.getState().composition, B, useApp.getState().datasets, { rowRange: undefined, panelRowRanges: undefined, panelViews: held(), activeId: "d" }).composition)!;
    expect(shownB[0].yLim).toEqual([1, 3]); // B's panel did not take A's range
    show(A);
    expect(ctx(a00).shown.yLim).toEqual([5, 9]);
    expect(ctx(keys(A)[1]).shown.yLim).toEqual([2, 20]);
  });
});
