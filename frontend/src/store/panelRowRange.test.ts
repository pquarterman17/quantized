// Per-panel row windows of a spatial page (ROW_RANGE_CONTRACT 3.6, P2/P3/P6/P7) through the real store: set as a view edit
// (one undo step), shifted by insert and delete in the live view and in other windows' saved views (one undo restores the
// data and the windows together), cleared by a replaced row count, never moved by another sheet's edits, left by a sort
// (which says so), dropped with a status when the panel's key no longer resolves, and round-tripped through a project file.
import { beforeEach, describe, expect, it } from "vitest";

import { spatialComposition } from "../lib/composition";
import { panelRangeKey } from "../lib/panelRowRanges";
import { defaultPlotView } from "../lib/plotview";
import { parseWorkspace, serializeWorkspace } from "../lib/workspace";
import type { Dataset } from "../lib/types";
import { dropStalePanelRanges, setPanelRowRange } from "./panelRowRangeSet";
import { markRowsReplaced } from "./rowRangeShift";
import { sortWorksheetRows } from "./sortRows";
import { useApp } from "./useApp";
import { mainWindow } from "./windowDefaults";
import { plotWindowView, syncPlotWindow } from "./windowDocuments";

const n = 200;
const sheet = (id: string): Dataset => ({
  id, name: `${id}.csv`,
  data: { time: Array.from({ length: n }, (_v, i) => i), values: Array.from({ length: n }, (_v, i) => [(i * 7) % n]), labels: ["v"], units: ["V"], metadata: {} },
});
const panel = (datasetId: string, col: number, fig?: string) => ({
  datasetId, xKey: null, yKeys: [0], xLim: [0, 1] as [number, number], yLim: [0, 1] as [number, number], xLog: false, yLog: false, row: 0, col,
  ...(fig ? { sourceFigureIds: [fig] } : {}),
});
const panels = [panel("d", 0, "Graph1/1"), panel("e", 1)];
const kd = panelRangeKey(panels[0], 0); // fig:Graph1/1@d
const ke = panelRangeKey(panels[1], 1); // idx:1@e
const held = () => useApp.getState().panelRowRanges;
const bg = () => plotWindowView(useApp.getState().plotWindows.find((w) => w.id === "w2")!).panelRowRanges;

beforeEach(() => {
  useApp.setState(useApp.getInitialState(), true);
  useApp.setState({ datasets: [sheet("d"), sheet("e")], activeId: "d", history: [], future: [], status: "", composition: spatialComposition(panels) });
});

describe("panel row windows in the real store", () => {
  it("keys name the panel's figure (else its place) and its sheet", () => {
    expect([kd, ke]).toEqual(["fig:Graph1/1@d", "idx:1@e"]);
  });

  it("sets, clears and undoes as one view edit; a window the sheet does not hold is refused, never clamped", () => {
    expect(setPanelRowRange(ke, { from: 20, to: 43 }, n)).toEqual({ ok: true });
    expect(held()).toEqual({ [ke]: { from: 20, to: 43 } });
    expect(setPanelRowRange(ke, { from: 20, to: 999 }, n)).toMatchObject({ ok: false, reason: expect.stringMatching(/beyond/) });
    expect(setPanelRowRange(ke, { from: 5, to: 2 }, n).ok).toBe(false);
    expect(held()).toEqual({ [ke]: { from: 20, to: 43 } });
    setPanelRowRange(ke, null, n);
    expect(held()).toBeUndefined();
    useApp.getState().undo();
    expect(held()).toEqual({ [ke]: { from: 20, to: 43 } });
    useApp.getState().undo();
    expect(held()).toBeUndefined();
  });

  it("insert above, inside and after moves, grows and spares it; another sheet's edit never moves it; one undo restores data and windows", () => {
    useApp.setState({ plotWindows: [{ ...syncPlotWindow(mainWindow("e", "w2"), { ...defaultPlotView(), panelRowRanges: { [ke]: { from: 20, to: 43 } } }), id: "w2" }] });
    setPanelRowRange(ke, { from: 20, to: 43 }, n);
    useApp.getState().insertRows("d", 0, 5); // the OTHER sheet
    expect(held()).toEqual({ [ke]: { from: 20, to: 43 } });
    useApp.getState().insertRows("e", 0, 2);
    expect(held()![ke]).toEqual({ from: 22, to: 45 });
    expect(bg()![ke]).toEqual({ from: 22, to: 45 });
    useApp.getState().insertRows("e", 30, 1);
    expect(held()![ke]).toEqual({ from: 22, to: 46 });
    useApp.getState().insertRows("e", 100, 5);
    expect(held()![ke]).toEqual({ from: 22, to: 46 });
    useApp.getState().undo();
    useApp.getState().undo();
    useApp.getState().undo();
    expect(held()![ke]).toEqual({ from: 20, to: 43 });
    expect(bg()![ke]).toEqual({ from: 20, to: 43 });
  });

  it("delete above moves it; deleting every row of it clears it with a status; one undo restores it", () => {
    setPanelRowRange(kd, { from: 20, to: 43 }, n);
    useApp.getState().deleteRows("d", [0, 1, 2]);
    expect(held()![kd]).toEqual({ from: 17, to: 40 });
    useApp.getState().deleteRows("d", Array.from({ length: 24 }, (_v, i) => 17 + i));
    expect(held()).toBeUndefined();
    expect(useApp.getState().status).toMatch(/rows 18-41 no longer exist: the panel row range was cleared/);
    useApp.getState().undo();
    expect(held()![kd]).toEqual({ from: 17, to: 40 });
  });

  it("a sort leaves it by position and the status line says so", () => {
    setPanelRowRange(kd, { from: 20, to: 43 }, n);
    sortWorksheetRows("d", 0, 1);
    expect(held()![kd]).toEqual({ from: 20, to: 43 });
    expect(useApp.getState().status).toMatch(/1 row range is by position and now covers different rows/);
  });

  it("a re-derive that changed the row count clears its sheet's windows only, with a status", () => {
    setPanelRowRange(kd, { from: 20, to: 43 }, n);
    setPanelRowRange(ke, { from: 1, to: 4 }, n);
    markRowsReplaced("d", true);
    expect(held()).toEqual({ [ke]: { from: 1, to: 4 } });
    expect(useApp.getState().status).toMatch(/panel row range \(rows 21-44\) was cleared/);
  });

  it("one re-import that clears a graph window AND a panel window says both, after the caller's own status", async () => {
    const { setPlotRowRange } = await import("./plotRowRangeSet");
    setPlotRowRange({ from: 5, to: 9 });
    setPanelRowRange(kd, { from: 20, to: 43 }, n);
    useApp.setState({ status: "Corrections applied: 200 -> 190 rows" });
    markRowsReplaced("d", true);
    expect(useApp.getState().rowRange).toBeUndefined();
    expect(held()).toBeUndefined();
    expect(useApp.getState().status).toBe(
      "Corrections applied: 200 -> 190 rows; The panel row range (rows 21-44) was cleared: the worksheet's rows were replaced; The plot row range (rows 6-10) was cleared: the worksheet's rows were replaced, so it no longer means the same rows.",
    );
  });

  it("a key that no longer resolves is dropped with a status, never attached to another panel by position", () => {
    setPanelRowRange(kd, { from: 20, to: 43 }, n);
    setPanelRowRange(ke, { from: 1, to: 4 }, n);
    // The page is re-derived with the panel of "e" now drawn from "d" at the same place: its old key must not follow.
    dropStalePanelRanges([panels[0], panel("d", 1)]);
    expect(held()).toEqual({ [kd]: { from: 20, to: 43 } });
    expect(useApp.getState().status).toMatch(/1 panel row range was dropped/);
  });

  it("round-trips a project at the v9 rung", () => {
    setPanelRowRange(ke, { from: 20, to: 43 }, n);
    const s = useApp.getState();
    const w = { ...syncPlotWindow(mainWindow("d", "w1"), { ...defaultPlotView(), panelRowRanges: s.panelRowRanges }), id: "w1" };
    const text = serializeWorkspace({ ...(s as unknown as Record<string, unknown>), plotWindows: [w], focusedWindowId: "w1" } as never);
    expect(JSON.parse(text).version).toBe(9);
    const back = parseWorkspace(text, { width: 1200, height: 800 });
    expect(plotWindowView(back.plotWindows[0]).panelRowRanges).toEqual({ [ke]: { from: 20, to: 43 } });
  });
});
