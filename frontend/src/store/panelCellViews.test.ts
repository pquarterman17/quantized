// The cells of a panel window with settings of their own, through the real store (docs/panels_own_contract.md, step 5): the scoped
// Axis and curve popups' commits write `PlotWindow.panel.cellViews`, one popup session is one undo step, the cell reads the same
// resolved object the export is built from (`cellPlotView`), a window nobody touched is the same cells as before, and the views
// survive a project file and a hand-edited one.
import { beforeEach, describe, expect, it } from "vitest";

import { axisDraft } from "../lib/axisDialogModel";
import { commitPanelAxes, type PanelAxisDrafts } from "../lib/panelAxisCommit";
import { cellKey, cellKeys, cellPanelKey, cellPlotView, parseCellPanelKey, resolvedCells } from "../lib/panelCells";
import { commitPanelCurve } from "../lib/panelCurveCommit";
import { panelContext } from "../lib/panelScope";
import { defaultPlotView } from "../lib/plotview";
import type { Dataset } from "../lib/types";
import { parseWorkspace, serializeWorkspace } from "../lib/workspace";
import { resetAllPanelViews, resetPanelView } from "./panelViewSet";
import { setPanelWindowLegend } from "./panelWindowLegend";
import { useApp } from "./useApp";

const sheet = (id: string): Dataset => ({
  id, name: `${id}.csv`,
  data: { time: [1, 2, 3, 4], values: [[1], [2], [3], [4]], labels: ["v"], units: ["V"], metadata: {} },
});
let winId = "";
const win = () => useApp.getState().plotWindows.find((w) => w.id === winId)!;
const cells = () => resolvedCells(win(), useApp.getState().datasets);
const ctx = (i: number) => panelContext(useApp.getState(), cells().keys[i])!;
const draft = (i: number, a: "x" | "y", edit: Record<string, unknown>): PanelAxisDrafts => ({ [a]: { ...axisDraft(ctx(i).view, a), ...edit } });

beforeEach(() => {
  useApp.setState(useApp.getInitialState(), true);
  useApp.setState({ datasets: [sheet("a"), sheet("b")], activeId: "a", history: [], future: [], status: "" });
  winId = useApp.getState().createPanelWindow(["a", "b", "a"], "grid");
  useApp.setState({ history: [], future: [] });
});

describe("cell keys", () => {
  it("name the n-th occurrence of a sheet, and the popup's key names its window", () => {
    expect(cellKeys(["a", "b", "a"])).toEqual([cellKey("a", 0), cellKey("b", 0), cellKey("a", 1)]);
    const k = cellPanelKey("w3", cellKey("a", 1));
    expect(parseCellPanelKey(k)).toEqual({ winId: "w3", cell: cellKey("a", 1) });
    expect(parseCellPanelKey("fig:fig-a-0@a")).toBeNull();
    expect(cells().keys[2]).toBe(cellPanelKey(winId, cellKey("a", 1)));
  });

  it("an untouched window is the same cells, and a cell with no override reads the default view", () => {
    const { panels, shown } = cells();
    expect(shown).toBe(panels);
    expect(cellPlotView(panels[0])).toEqual(defaultPlotView());
  });
});

describe("the scoped popups on a cell", () => {
  it("an Axis commit writes only the fields changed, to that cell alone, as one undo step", () => {
    expect(commitPanelAxes(cells().keys[1], draft(1, "x", { from: "2", to: "8" }), ctx(1).grid)).toMatchObject({ ok: true });
    expect(win().panel?.cellViews).toEqual({ [cellKey("b", 0)]: { xLim: [2, 8] } });
    expect(commitPanelAxes(cells().keys[1], draft(1, "y", { title: "Signal", scale: "log" }), ctx(1).grid)).toMatchObject({ ok: true });
    expect(win().panel?.cellViews?.[cellKey("b", 0)]).toMatchObject({ xLim: [2, 8], yAxisLabel: "Signal", yLog: true });
    expect(win().panel?.cellViews?.[cellKey("a", 0)]).toBeUndefined();
    expect(useApp.getState().history.length).toBe(2);
    useApp.getState().undo();
    expect(win().panel?.cellViews).toEqual({ [cellKey("b", 0)]: { xLim: [2, 8] } });
    useApp.getState().undo();
    expect(win().panel?.cellViews).toBeUndefined();
  });

  it("a cell without a range of its own takes a log scale (autoscale), and shows an empty From and To", () => {
    expect(axisDraft(ctx(0).view, "x")).toMatchObject({ from: "", to: "" });
    expect(commitPanelAxes(cells().keys[0], draft(0, "y", { scale: "log" }), ctx(0).grid)).toMatchObject({ ok: true });
    expect(cellPlotView(cells().shown[0]).yScale).toBe("log");
    expect(cellPlotView(cells().shown[1]).yScale).toBe("linear");
  });

  it("Apply to all cells reaches every cell once, as one write", () => {
    const before = useApp.getState().history.length;
    const r = commitPanelAxes(cells().keys[0], draft(0, "y", { title: "Same" }), ctx(0).grid, "all");
    expect(r).toMatchObject({ ok: true });
    expect(Object.keys(win().panel?.cellViews ?? {})).toHaveLength(3);
    expect(useApp.getState().history.length).toBe(before + 1);
  });

  it("the curve popup writes the curve's look and name by its own channel; the cell and the export read the same object", () => {
    expect(commitPanelCurve(cells().keys[0], 0, { color: "#ff0000", width: 3 }, "Hot")).toMatchObject({ ok: true });
    const v = cellPlotView(cells().shown[0]);
    expect(v.seriesStyles[0]).toMatchObject({ color: "#ff0000", width: 3 });
    expect(v.seriesLabels[0]).toBe("Hot");
    expect(cellPlotView(cells().shown[1]).seriesStyles).toEqual({});
  });

  it("Reset this panel and Reset all panels clear a window's cells", () => {
    commitPanelAxes(cells().keys[0], draft(0, "x", { from: "2", to: "8" }), ctx(0).grid);
    commitPanelAxes(cells().keys[1], draft(1, "x", { from: "3", to: "9" }), ctx(1).grid);
    expect(resetPanelView(cells().keys[0])).toBe(true);
    expect(Object.keys(win().panel?.cellViews ?? {})).toEqual([cellKey("b", 0)]);
    expect(resetAllPanelViews(cells().keys[1])).toBe(1);
    expect(win().panel?.cellViews).toBeUndefined();
  });

  it("a cell whose window is gone refuses, and a page's popups are untouched by a window's keys", () => {
    const key = cells().keys[0];
    useApp.setState({ plotWindows: useApp.getState().plotWindows.filter((w) => w.id !== winId) });
    expect(panelContext(useApp.getState(), key)).toBeNull();
    expect(commitPanelAxes(key, {}, true)).toMatchObject({ ok: false });
  });
});

describe("saved form", () => {
  it("round-trips through a project file; a hand-edited cell view is validated where it is read", () => {
    commitPanelAxes(cells().keys[0], draft(0, "x", { from: "2", to: "8" }), ctx(0).grid);
    const back = parseWorkspace(serializeWorkspace(useApp.getState()));
    const w = back.plotWindows?.find((x) => x.id === winId);
    expect(w?.panel?.cellViews).toEqual({ [cellKey("a", 0)]: { xLim: [2, 8] } });
    // a wrong type or order is ignored, never clamped
    useApp.setState({ plotWindows: useApp.getState().plotWindows.map((x) => (x.id === winId ? { ...x, panel: { ...x.panel!, cellViews: { [cellKey("a", 0)]: { xLim: [9, 1], yLog: "yes" } } as never } } : x)) });
    expect(cells().shown[0].xLim.every(Number.isNaN)).toBe(true);
    expect(cellPlotView(cells().shown[0]).xLim).toBeNull();
  });
});

describe("the window's Legend setting", () => {
  it("is none until set, one undo step, kept by a project file, and a bad value reads as none", () => {
    expect(win().panel?.legend).toBeUndefined();
    setPanelWindowLegend(winId, "all");
    expect(win().panel?.legend).toBe("all");
    expect(useApp.getState().history.length).toBe(1);
    setPanelWindowLegend(winId, "all");
    expect(useApp.getState().history.length).toBe(1);
    const back = parseWorkspace(serializeWorkspace(useApp.getState()));
    expect(back.plotWindows?.find((x) => x.id === winId)?.panel?.legend).toBe("all");
    useApp.getState().undo();
    expect(win().panel?.legend).toBeUndefined();
    setPanelWindowLegend(winId, "first");
    setPanelWindowLegend(winId, "none");
    expect("legend" in (win().panel ?? {})).toBe(false);
    useApp.setState({ plotWindows: useApp.getState().plotWindows.map((x) => (x.id === winId ? { ...x, panel: { ...x.panel!, legend: "bogus" as never } } : x)) });
    const reread = parseWorkspace(serializeWorkspace(useApp.getState()));
    expect(reread.plotWindows?.find((x) => x.id === winId)?.panel?.legend).toBeUndefined();
  });
});
