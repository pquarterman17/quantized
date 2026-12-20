// One imported panel's own view through the real store (docs/panels_own_contract.md): the scoped Axis popup's commit writes
// ONLY the fields the user changed (an override never freezes the other import values), a field set back to the import's
// value leaves the override, one Apply is one undo step, a page that is merely not shown keeps its views while a panel whose
// figure or sheet is gone loses them, and the whole thing round-trips through a project file and reaches the page's panels
// through the one resolver (`windowSpatialSheets`) that screen and "Export page" both call.
import { beforeEach, describe, expect, it } from "vitest";

import { axisDraft } from "../lib/axisDialogModel";
import { spatialComposition, spatialPanelsOf } from "../lib/composition";
import { commitPanelAxes, panelAxisWhy, type PanelAxisDrafts } from "../lib/panelAxisCommit";
import { panelRangeKey } from "../lib/panelRowRanges";
import { panelContext } from "../lib/panelScope";
import type { PanelViews } from "../lib/panelViews";
import { windowSpatialSheets } from "../lib/panelRowRanges";
import { defaultPlotView } from "../lib/plotview";
import type { Dataset } from "../lib/types";
import { parseWorkspace, serializeWorkspace } from "../lib/workspace";
import { sanitizePlotView } from "../lib/plotviewRead";
import { mainWindow } from "./windowDefaults";
import { plotWindowView, syncPlotWindow } from "./windowDocuments";
import { dropStalePanelViews, resetPanelView } from "./panelViewSet";
import { useApp } from "./useApp";

const sheet = (id: string): Dataset => ({
  id, name: `${id}.csv`,
  data: { time: [1, 2, 3, 4], values: [[1], [2], [3], [4]], labels: ["v"], units: ["V"], metadata: {} },
});
const panel = (datasetId: string, row: number, fig?: string) => ({
  datasetId, xKey: null, yKeys: [0], xLim: [1, 10] as [number, number], yLim: [2, 20] as [number, number], xLog: false, yLog: false, xStep: 3, row, col: 0,
  ...(fig ? { sourceFigureIds: [fig] } : {}),
});
// panel 2 has its own X range: the two do not share an axis unless a test says so
const panels = [panel("d", 0, "fig-a-0"), { ...panel("d", 1, "fig-a-1"), xLim: [1, 12] as [number, number] }];
const k0 = panelRangeKey(panels[0], 0);
const k1 = panelRangeKey(panels[1], 1);
const held = () => useApp.getState().panelViews;
const ctx = (key: string) => panelContext(useApp.getState(), key)!;
/** The draft of axis `a` of panel `key` with `edit` applied, as the popup would hold it. */
const draft = (key: string, a: "x" | "y", edit: Record<string, unknown>): PanelAxisDrafts => ({ [a]: { ...axisDraft(ctx(key).view, a), ...edit } });

beforeEach(() => {
  useApp.setState(useApp.getInitialState(), true);
  useApp.setState({
    datasets: [sheet("d")], activeId: "d", history: [], future: [], status: "", composition: spatialComposition(panels),
    originFigures: [{ id: "fig-a-0" }, { id: "fig-a-1" }] as never,
  });
});

describe("the scoped Axis popup's commit", () => {
  it("writes only the fields changed: the other import values are never frozen", () => {
    expect(commitPanelAxes(k0, draft(k0, "x", { from: "2", to: "8" }), ctx(k0).grid)).toMatchObject({ ok: true });
    expect(held()).toEqual({ [k0]: { xLim: [2, 8] } });
    expect(commitPanelAxes(k0, draft(k0, "y", { title: "Signal" }), ctx(k0).grid)).toMatchObject({ ok: true });
    expect(held()).toEqual({ [k0]: { xLim: [2, 8], yAxisLabel: "Signal" } });
    expect(held()?.[k1]).toBeUndefined();
  });

  it("a field put back to the import's value leaves the override, and an empty override leaves the file", () => {
    commitPanelAxes(k0, draft(k0, "x", { from: "2", to: "8" }), ctx(k0).grid);
    commitPanelAxes(k0, draft(k0, "x", { from: "1", to: "10" }), ctx(k0).grid);
    expect(held()).toBeUndefined();
  });

  it("scale, step, tick format and grid are each their own override; the format writes only the keys edited", () => {
    const pageGrid = ctx(k0).grid;
    commitPanelAxes(k0, draft(k0, "y", { scale: "log" }), ctx(k0).grid);
    commitPanelAxes(k0, draft(k0, "x", { increment: "2", digits: "4" }), ctx(k0).grid);
    commitPanelAxes(k0, {}, !ctx(k0).grid);
    expect(held()).toEqual({ [k0]: { yLog: true, xStep: 2, fmt: { x: { digits: 4 } }, showGrid: !pageGrid } });
  });

  it("refuses with the reason, writing nothing: one limit alone, from above to, a log axis from zero", () => {
    expect(commitPanelAxes(k0, draft(k0, "x", { from: "2", to: "" }), ctx(k0).grid)).toMatchObject({ ok: false, reason: expect.stringMatching(/both limits/) });
    expect(commitPanelAxes(k0, draft(k0, "x", { from: "9", to: "2" }), ctx(k0).grid)).toMatchObject({ ok: false });
    useApp.setState({ composition: spatialComposition([{ ...panels[0], yLim: [0, 20] }, panels[1]]) });
    expect(commitPanelAxes(k0, draft(k0, "y", { scale: "log" }), ctx(k0).grid)).toMatchObject({ ok: false, reason: expect.stringMatching(/positive limits/) });
    expect(held()).toBeUndefined();
  });

  it("one Apply is one undo step, and nothing edited records nothing", () => {
    commitPanelAxes(k0, {}, ctx(k0).grid);
    expect(useApp.getState().history).toHaveLength(0);
    commitPanelAxes(k0, draft(k0, "x", { from: "2", to: "8", title: "Q" }), ctx(k0).grid);
    expect(useApp.getState().history).toHaveLength(1);
    useApp.getState().undo();
    expect(held()).toBeUndefined();
  });

  it("an axis shared with the panel below takes no title or number format (its range stays editable)", () => {
    const flush = [{ ...panels[0], xLim: [1, 10] as [number, number] }, { ...panels[1], xLim: [1, 10] as [number, number] }];
    useApp.setState({ composition: spatialComposition(flush) });
    expect(panelAxisWhy("title", "x", ctx(k0))).toMatch(/shares its X axis/);
    expect(panelAxisWhy("from", "x", ctx(k0))).toBeNull();
    expect(panelAxisWhy("title", "x", ctx(k1))).toBeNull(); // the bottom panel draws it
    expect(panelAxisWhy("rotate", "y", ctx(k1))).toMatch(/takes this from the page/);
  });
});

describe("panels that draw one X axis (a flush stack)", () => {
  const flush = [{ ...panels[0], yLim: [0, 5] as [number, number] }, { ...panels[1], xLim: [1, 10] as [number, number], yLim: [0, 7] as [number, number] }];
  beforeEach(() => useApp.setState({ composition: spatialComposition(flush) }));

  it("a range, scale or step edited on one panel of the run is set on every panel of it; the title stays on the bottom panel", () => {
    expect(ctx(k0).run.map((r) => r.index)).toEqual([0, 1]);
    expect(commitPanelAxes(k1, draft(k1, "x", { from: "2", to: "9", increment: "2" }), ctx(k1).grid)).toMatchObject({ ok: true, note: expect.stringMatching(/shared by 2 panels/) });
    expect(held()).toEqual({ [k0]: { xLim: [2, 9], xStep: 2 }, [k1]: { xLim: [2, 9], xStep: 2 } });
    expect(ctx(k0).sharesX).toBe(true); // still one axis: the run did not come apart
    expect(useApp.getState().history).toHaveLength(1);
    useApp.getState().undo();
    expect(held()).toBeUndefined();
  });

  it("a title or tick format is edited on the panel that draws the axis only; a Y edit touches one panel", () => {
    commitPanelAxes(k1, draft(k1, "x", { title: "Q" }), ctx(k1).grid);
    commitPanelAxes(k0, draft(k0, "y", { from: "1", to: "4" }), ctx(k0).grid);
    expect(held()).toEqual({ [k1]: { xAxisLabel: "Q" }, [k0]: { yLim: [1, 4] } });
  });

  it("Reset this panel puts the whole shared axis back, and only the X fields of the others", () => {
    commitPanelAxes(k1, draft(k1, "x", { from: "2", to: "9" }), ctx(k1).grid);
    commitPanelAxes(k0, draft(k0, "y", { from: "1", to: "4" }), ctx(k0).grid);
    expect(resetPanelView(k1, [k0])).toBe(true);
    expect(held()).toEqual({ [k0]: { yLim: [1, 4] } });
  });
});

describe("what the page's panels read", () => {
  it("the one resolver folds the override into the fields the screen and the export read; an untouched page is the same array", () => {
    const s = () => useApp.getState();
    const view = (v: { panelViews?: PanelViews }) => ({ rowRange: undefined, panelRowRanges: undefined, panelViews: v.panelViews, activeId: "d" });
    const before = spatialPanelsOf(s().composition)!;
    expect(windowSpatialSheets(s().composition, before, s().datasets, view(s())).composition).toBe(s().composition);
    const pg = ctx(k1).pageGrid;
    commitPanelAxes(k1, draft(k1, "y", { scale: "log", title: "R" }), !pg);
    const shown = spatialPanelsOf(windowSpatialSheets(s().composition, before, s().datasets, view(s())).composition)!;
    expect(shown[0]).toBe(before[0]);
    expect(shown[1]).toMatchObject({ yLog: true, yAxisLabel: "R", showGrid: !pg, xLim: [1, 12], xStep: 3 });
  });

  it("a hand-edited entry is validated where read: a wrong type or order is ignored, a log from zero is not applied", () => {
    useApp.setState({ panelViews: { [k0]: { xLim: [5, 1], yLim: "no", yLog: true, xStep: -1, showGrid: 3 } as never, [k1]: { yLim: [0, 5], yLog: true } } });
    const s = useApp.getState();
    const shown = spatialPanelsOf(windowSpatialSheets(s.composition, spatialPanelsOf(s.composition)!, s.datasets, { rowRange: undefined, panelRowRanges: undefined, panelViews: s.panelViews, activeId: "d" }).composition)!;
    expect(shown[0]).toMatchObject({ xLim: [1, 10], yLim: [2, 20], xStep: 3, yLog: true });
    expect(shown[1]).toMatchObject({ yLim: [0, 5], yLog: false });
  });
});

describe("hygiene, reset and the file", () => {
  it("a page that is not shown keeps its views; a panel whose figure, sheet or sheet binding is gone loses them", () => {
    useApp.setState({ panelViews: { [k0]: { yLim: [3, 4] }, "fig:fig-b-0@z": { yLim: [3, 4] }, "fig:gone@d": { yLim: [3, 4] }, "fig:fig-a-1@other": { yLim: [3, 4] } } });
    useApp.setState({ originFigures: [{ id: "fig-a-0" }, { id: "fig-a-1" }, { id: "fig-b-0" }] as never, datasets: [sheet("d"), sheet("other"), sheet("z")] });
    dropStalePanelViews(spatialPanelsOf(useApp.getState().composition)!);
    // fig-b-0 is another page (kept); fig:gone has no entry; fig-a-1 is now bound to d, not "other"
    expect(Object.keys(held()!).sort()).toEqual([k0, "fig:fig-b-0@z"].sort());
    expect(useApp.getState().status).toMatch(/2 panel settings were dropped/);
    useApp.setState({ datasets: [sheet("d")] });
    dropStalePanelViews(spatialPanelsOf(useApp.getState().composition)!);
    expect(Object.keys(held()!)).toEqual([k0]); // sheet z left the project
  });

  it("Reset this panel is one undo step back to the import; the other panels keep theirs", () => {
    commitPanelAxes(k0, draft(k0, "x", { from: "2", to: "8" }), ctx(k0).grid);
    commitPanelAxes(k1, draft(k1, "x", { from: "3", to: "9" }), ctx(k1).grid);
    expect(resetPanelView(k0)).toBe(true);
    expect(held()).toEqual({ [k1]: { xLim: [3, 9] } });
    expect(resetPanelView(k0)).toBe(false);
    useApp.getState().undo();
    expect(held()?.[k0]).toEqual({ xLim: [2, 8] });
  });

  it("is saved with the project and read back WITHOUT raising the file version (v0.46.0 drops the key safely); at most 256 panels are read", () => {
    const file = (views: unknown) => {
      const s = useApp.getState();
      const w = { ...syncPlotWindow(mainWindow("d", "w1"), { ...defaultPlotView(), panelViews: views as never }), id: "w1" };
      return serializeWorkspace({ ...(s as unknown as Record<string, unknown>), plotWindows: [w], focusedWindowId: "w1" } as never);
    };
    const pg = ctx(k0).pageGrid;
    commitPanelAxes(k0, draft(k0, "x", { from: "2", to: "8", title: "Q" }), !pg);
    const text = file(held());
    expect(JSON.parse(text).version).toBe(JSON.parse(file(undefined)).version);
    const back = parseWorkspace(text, { width: 1200, height: 800 });
    expect(plotWindowView(back.plotWindows[0]).panelViews).toEqual({ [k0]: { xLim: [2, 8], xAxisLabel: "Q", showGrid: !pg } });
    const many = Object.fromEntries(Array.from({ length: 300 }, (_v, i) => [`idx:${i}@d`, { showGrid: true }]));
    expect(Object.keys(sanitizePlotView({ ...defaultPlotView(), panelViews: many }).panelViews ?? {})).toHaveLength(256);
  });
});
