// A spatial panel's window that FOLLOWS a named range (ROW_RANGE_CONTRACT 3.6 P2 + 5.2), through the real store: resolved
// when linked, re-read after a retarget, an insert, a delete and a deleted range (refused, never widened), undone as one
// step, never linked across sheets, left by the by-position shift, counted once in a sort's note, and round-tripped through a
// project file (the link survives; a range moved while the file was closed wins over the saved cache).
import { waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it } from "vitest";

import { spatialComposition } from "../lib/composition";
import { panelRangeKey, panelWindows, spatialWindowRefusals, windowSpatialSheets } from "../lib/panelRowRanges";
import { defaultPlotView } from "../lib/plotview";
import type { Dataset } from "../lib/types";
import { parseWorkspace, serializeWorkspace } from "../lib/workspace";
import { defineNamedRange, removeNamedRange, retargetNamedRange } from "./namedRanges";
import { linkPanelRowRange, setPanelRowRange } from "./panelRowRangeSet";
import { resetRangeLinkSyncForTests } from "./rangeLinkSync";
import { rowRangeOrderNote } from "./rowRangeShift";
import { useApp } from "./useApp";
import { mainWindow } from "./windowDefaults";
import { syncPlotWindow } from "./windowDocuments";

const n = 50;
const sheet = (id: string): Dataset => ({
  id, name: `${id}.csv`,
  data: { time: Array.from({ length: n }, (_v, i) => i), values: Array.from({ length: n }, (_v, i) => [i * 3]), labels: ["v"], units: [""], metadata: {} },
});
const panels = [1, 2].map((col) => ({ datasetId: col === 1 ? "d" : "e", xKey: null, yKeys: [0], xLim: [0, 1] as [number, number], yLim: [0, 1] as [number, number], xLog: false, yLog: false, row: 0, col: col - 1, sourceFigureIds: [`G/${col}`] }));
const ke = panelRangeKey(panels[1], 1); // fig:G/2@e
const held = () => useApp.getState().panelRowRanges?.[ke];
let id = "";

beforeEach(() => {
  resetRangeLinkSyncForTests();
  useApp.setState(useApp.getInitialState(), true);
  useApp.setState({ datasets: [sheet("d"), sheet("e")], activeId: "d", history: [], future: [], status: "", composition: spatialComposition(panels) });
  const made = defineNamedRange({ name: "Base", scope: "sheet", datasetId: "e", cols: [0], rows: { from: 10, to: 19 } });
  id = made.ok ? made.id : "";
});

describe("a panel window that follows a named range", () => {
  it("links to the range's rows now, with its name, in one undo step", () => {
    expect(linkPanelRowRange(ke, id)).toEqual({ ok: true });
    expect(held()).toEqual({ from: 10, to: 19, named: id, namedAs: "Base" });
    useApp.getState().undo();
    expect(held()).toBeUndefined();
  });

  it("the panel draws exactly the named rows (numpy: np.arange(n)[10:20] * 3), and the graph's other panel is untouched", () => {
    linkPanelRowRange(ke, id);
    const s = useApp.getState();
    const w = windowSpatialSheets(s.composition, panels, s.datasets, { rowRange: null, panelRowRanges: s.panelRowRanges, activeId: "d" });
    const cut = w.sheets.find((d) => d.id.includes("#win:"))!;
    expect(cut.data.values.map((r) => r[0])).toEqual(Array.from({ length: 10 }, (_v, i) => (10 + i) * 3));
    expect(w.sheets.find((d) => d.id === "d")!.data.time).toHaveLength(n);
  });

  it("follows a retarget, a row insert above it and a delete inside it (the range shifts itself; the window is re-read)", () => {
    linkPanelRowRange(ke, id);
    expect(retargetNamedRange(id, { datasetId: "e", cols: [0], rows: { from: 20, to: 29 } })).toMatchObject({ ok: true });
    expect(held()).toMatchObject({ from: 20, to: 29, named: id });
    useApp.getState().insertRows("e", 0, 2);
    expect(held()).toMatchObject({ from: 22, to: 31, named: id }); // moved once, not twice
    useApp.getState().deleteRows("e", [25, 26]);
    expect(held()).toMatchObject({ from: 22, to: 29, named: id });
  });

  it("is refused with the reason when the range is deleted (never every row), and Undo brings range and link back", () => {
    linkPanelRowRange(ke, id);
    expect(removeNamedRange(id, { confirmed: true })).toMatchObject({ removed: true });
    expect(held()).toMatchObject({ from: 0, to: -1, named: id, refused: "the named range was removed" });
    const s = useApp.getState();
    expect(spatialWindowRefusals(panels, s.datasets, { rowRange: null, panelRowRanges: s.panelRowRanges, activeId: "d" })).toEqual(["panel 2 row range: the named range was removed"]);
    const w = windowSpatialSheets(s.composition, panels, s.datasets, { rowRange: null, panelRowRanges: s.panelRowRanges, activeId: "d" });
    expect(w.sheets.find((d) => d.id.includes("#win:"))!.data.time).toHaveLength(0); // no rows, not every row
    useApp.getState().undo();
    expect(held()).toEqual({ from: 10, to: 19, named: id, namedAs: "Base" });
  });

  it("a named range on another sheet is refused, with nothing changed", () => {
    const other = defineNamedRange({ name: "Elsewhere", scope: "sheet", datasetId: "d", cols: [0], rows: { from: 1, to: 3 } });
    expect(linkPanelRowRange(ke, other.ok ? other.id : "")).toEqual({ ok: false, reason: "named range Elsewhere is on d.csv, not on this worksheet" });
    expect(held()).toBeUndefined();
  });

  it("typing a window replaces the link with the typed rows", () => {
    linkPanelRowRange(ke, id);
    setPanelRowRange(ke, { from: 3, to: 5 }, n);
    expect(held()).toEqual({ from: 3, to: 5 });
  });

  it("is counted once in a sort's note, as the named range, not again as the panel", () => {
    linkPanelRowRange(ke, id);
    expect(rowRangeOrderNote("e")).toBe("; 1 row range is by position and now covers different rows");
  });

  it("a window whose range cannot be linked at all draws every row only when no link was made", () => {
    expect(panelWindows(panels, useApp.getState().datasets, { rowRange: null, panelRowRanges: undefined, activeId: "d" }).map((w) => w.range)).toEqual([undefined, undefined]);
  });

  it("survives the project file, and a range moved while the file was closed wins over the saved cache", async () => {
    linkPanelRowRange(ke, id);
    const s = useApp.getState();
    const w = { ...syncPlotWindow(mainWindow("d", "w1"), { ...defaultPlotView(), panelRowRanges: s.panelRowRanges }), id: "w1" };
    const doc = JSON.parse(serializeWorkspace({ ...(s as unknown as Record<string, unknown>), plotWindows: [w], focusedWindowId: "w1" } as never)) as { version: number; namedRanges: { target: { rows: { from: number; to: number } } }[] };
    expect(doc.version).toBe(9);
    doc.namedRanges[0].target.rows = { from: 30, to: 34 };
    resetRangeLinkSyncForTests();
    useApp.setState({ datasets: [], namedRanges: [], plotWindows: [], panelRowRanges: undefined });
    useApp.getState().loadWorkspace(parseWorkspace(JSON.stringify(doc), { width: 1200, height: 800 }));
    await waitFor(() => expect(held()).toMatchObject({ from: 30, to: 34, named: id, namedAs: "Base" }));
  });
});
