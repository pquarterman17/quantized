// The graph-in-a-sheet commands through the real store: one undo step each, the data untouched, refusals say why, the picture follows its row
// through the real row actions and its sheet through Duplicate.

import { beforeEach, describe, expect, it } from "vitest";

import { CELL_GRAPHS_KEY, graphsOf } from "../lib/cellGraphs";
import { publishSheetCursor } from "../lib/sheetCursor";
import { sortWorksheetRows } from "./sortRows";
import { useApp } from "./useApp";
import { goToGraph, insertGraphIntoSheet, placeGraph, removeGraph, resizeGraph } from "./worksheetGraphs";
import { useParamDialog } from "./paramDialog";

const grp = Array.from({ length: 12 }, (_, r) => 12 - r);
beforeEach(() => {
  useApp.setState({
    datasets: [{ id: "d1", name: "s.csv", data: { time: grp.map((_, r) => r), values: grp.map((g, r) => [g, r]), labels: ["G", "V"], units: ["", ""], metadata: {} } }],
    activeId: "d1",
    history: [],
  });
});
const ds = () => useApp.getState().datasets[0];
const pics = () => graphsOf(ds().data.metadata);
const win = () => useApp.getState().plotWindows[0].id;

describe("worksheet graphs", () => {
  it("place, resize, remove: one undo step each; the values never change", () => {
    const values = JSON.stringify(ds().data.values);
    expect(placeGraph("d1", { row: 2, col: 0, rows: 4, cols: 2, kind: "window", id: win() })).toBe(true);
    expect(pics()).toMatchObject([{ row: 2, col: 0, rows: 4, cols: 2 }]);
    expect(useApp.getState().history).toHaveLength(1);
    expect(resizeGraph("d1", 2, 0, 5, 1)).toBe(true);
    expect(pics()[0]).toMatchObject({ rows: 5, cols: 1 });
    expect(removeGraph("d1", 2, 0)).toBe(true);
    expect(ds().data.metadata?.[CELL_GRAPHS_KEY]).toBeUndefined();
    useApp.getState().undo();
    expect(pics()[0]).toMatchObject({ rows: 5 });
    useApp.getState().undo();
    expect(pics()[0]).toMatchObject({ rows: 4 });
    useApp.getState().undo();
    expect(pics()).toEqual([]);
    expect(JSON.stringify(ds().data.values)).toBe(values);
  });
  it("refuses with a status and no history entry when it does not fit", () => {
    expect(placeGraph("d1", { row: 10, col: 0, rows: 5, cols: 1, kind: "window", id: win() })).toBe(false);
    expect(useApp.getState().history).toHaveLength(0);
    expect(useApp.getState().status).toMatch(/graph not placed: the sheet has 2 rows/);
  });
  it("the picture follows its row through insert, delete and a data sort", () => {
    placeGraph("d1", { row: 4, col: 0, rows: 3, cols: 2, kind: "window", id: win() });
    useApp.getState().insertRows("d1", 1, 2); // two blank rows above
    expect(pics()[0]).toMatchObject({ row: 6, rows: 3 });
    useApp.getState().deleteRows("d1", [0]);
    expect(pics()[0]).toMatchObject({ row: 5 });
    sortWorksheetRows("d1", 0, 1); // G ascending reverses the order: the anchor row moves with its row
    const row = pics()[0].row;
    expect(ds().data.time.length).toBe(13);
    expect(row).toBe(ds().data.values.findIndex((v) => v[1] === 4)); // the row that carried the anchor (V = 4)
    useApp.getState().deleteRows("d1", [row]); // delete the anchor's own row
    expect(pics()).toEqual([]);
  });
  it("Duplicate carries the picture, pointing at the same graph", async () => {
    placeGraph("d1", { row: 2, col: 0, rows: 4, cols: 2, kind: "window", id: win() });
    await useApp.getState().duplicateDataset("d1");
    const copy = useApp.getState().datasets.find((d) => d.id !== "d1")!;
    expect(graphsOf(copy.data.metadata)).toMatchObject([{ row: 2, rows: 4, kind: "window", id: win() }]);
  });
  it("an unknown sheet is a no-op", () => {
    useApp.setState((s) => ({ datasets: s.datasets.map((d) => ({ ...d, data: { ...d.data, metadata: { ...d.data.metadata, __quantized_cell_graphs: undefined } } })) }));
    expect(placeGraph("nope", { row: 0, col: 0, rows: 1, cols: 1, kind: "window", id: "x" })).toBe(false);
  });
  it("go to graph focuses a window and opens the Plot tab; a removed graph returns false", () => {
    const id = win();
    useApp.setState({ stageTab: "worksheet" });
    expect(goToGraph({ kind: "window", id })).toBe(true);
    expect(useApp.getState().stageTab).toBe("plot");
    expect(goToGraph({ kind: "window", id: "win-gone" })).toBe(false);
    expect(goToGraph({ kind: "figure", id: "fig-gone" })).toBe(false);
  });
});

describe("Insert > Graph into sheet", () => {
  it("asks for the graph and size, anchors at the published cursor cell, and places it", async () => {
    publishSheetCursor("d1", { row: 3, col: 1 });
    const done = insertGraphIntoSheet("d1");
    await Promise.resolve();
    const dlg = useParamDialog.getState();
    expect(dlg.title).toBe("Graph into sheet");
    expect(dlg.message).toMatch(/V, row 4/);
    dlg.resolve?.({ graph: "0", rows: 4, cols: 1 });
    dlg.close();
    await done;
    expect(pics()).toMatchObject([{ row: 3, col: 1, rows: 4, cols: 1, kind: "window" }]);
    publishSheetCursor(null, null);
  });
  it("says why when nothing can be placed", async () => {
    useApp.setState({ plotWindows: [], editableFigures: [] });
    await insertGraphIntoSheet("d1");
    expect(useApp.getState().status).toMatch(/no graph to place/);
    expect(pics()).toEqual([]);
  });
});
