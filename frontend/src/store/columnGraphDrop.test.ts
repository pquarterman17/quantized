// Worksheet columns dropped onto a graph (Origin's drag a column onto a plot):
// through the real store actions, one undo step each.
import { beforeEach, describe, expect, it } from "vitest";

import { defaultPlotView, type PlotWindow } from "../lib/plotview";
import type { Dataset } from "../lib/types";
import { linkedGraphYTitle } from "../lib/linkedCurves";
import { useToasts } from "./toasts";
import { useApp } from "./useApp";
import { addDroppedColumns, decodeColumns } from "./columnGraphDrop";

const sheet = (id: string, labels: string[]): Dataset => ({
  id,
  name: `S${id}`,
  data: { time: [0, 1, 2], values: [0, 1, 2].map((r) => labels.map((_, c) => r + c)), labels, units: labels.map(() => ""), metadata: {} },
});
const win = (datasetId: string): PlotWindow => ({
  id: "w1", kind: "plot", title: "", datasetId, geometry: { x: 0, y: 0, w: 400, h: 300 }, z: 0,
  winState: "normal", view: defaultPlotView(), bg: "theme", linkGroup: null, pinned: false,
});
const st = () => useApp.getState();
const graph = () => st().datasets.find((d) => d.linkedCurves);
const hist = () => st().history.map((h) => h.label);

beforeEach(() => {
  useToasts.setState({ toasts: [] });
  useApp.setState({
    ...defaultPlotView(),
    datasets: [sheet("a", ["A", "B", "C", "D"]), sheet("b", ["P", "Q"])],
    activeId: "a", plotWindows: [win("a")], focusedWindowId: "w1", history: [], future: [],
    yKeys: [0], seriesStyles: { 0: { width: 0, marker: true, color: "#123456" } },
  });
});

describe("columns of the graph's own sheet", () => {
  it("add as Y: one undo step, and the new curve keeps the plot's scatter look (never its colour)", async () => {
    expect(await addDroppedColumns("a", { datasetId: "a", cols: [1, 2] }, "y")).toBe(true);
    expect(st().yKeys).toEqual([0, 1, 2]);
    expect(st().seriesStyles[1]).toEqual({ width: 0, marker: true });
    expect(hist()).toEqual(["add columns to graph"]);
    expect(useToasts.getState().toasts.at(-1)?.msg).toBe("Added B, C to Sa (left Y)");
    st().undo();
    expect(st().yKeys).toEqual([0]);
    st().redo();
    expect(st().yKeys).toEqual([0, 1, 2]);
  });
  it("the toast names the WINDOW (its title, not the dataset) and what the column became there", async () => {
    useApp.setState({ plotWindows: [{ ...win("a"), title: "Sa (2)" }] });
    const last = () => useToasts.getState().toasts.at(-1)?.msg;
    await addDroppedColumns("a", { datasetId: "a", cols: [1] }, "x", "w1");
    expect(last()).toBe("Set B as X of Sa (2)");
    await addDroppedColumns("a", { datasetId: "a", cols: [2] }, "y2", "w1");
    expect(last()).toBe("Added C to Sa (2) (right Y)");
    await addDroppedColumns("a", { datasetId: "a", cols: [3] }, null, "w1");
    expect(last()).toBe("Added D to Sa (2)");
  });
  it("the Y2 band puts it on the right axis in the same single step", async () => {
    await addDroppedColumns("a", { datasetId: "a", cols: [2] }, "y2");
    expect(st().y2Keys).toEqual([2]);
    expect(hist()).toHaveLength(1);
    st().undo();
    expect(st().y2Keys).toBeNull();
  });
  it("the X band sets the X channel; two columns on X, or a no-op, are refused with a reason", async () => {
    expect(await addDroppedColumns("a", { datasetId: "a", cols: [1, 2] }, "x")).toBe(false);
    expect(st().xKey).toBeNull();
    expect(await addDroppedColumns("a", { datasetId: "a", cols: [1] }, "x")).toBe(true);
    expect(st().xKey).toBe(1);
    expect(await addDroppedColumns("a", { datasetId: "a", cols: [0] }, "y")).toBe(false); // already plotted
    expect(useToasts.getState().toasts.at(-1)?.msg).toMatch(/already/);
  });
  it("Label / Ignore columns and a stale payload are not curves", async () => {
    useApp.setState({ datasets: [{ ...sheet("a", ["A", "B", "C", "D"]), channelRoles: { 1: "label" } }, sheet("b", ["P", "Q"])] });
    expect(await addDroppedColumns("a", { datasetId: "a", cols: [1] }, null)).toBe(false);
    expect(await addDroppedColumns("a", { datasetId: "gone", cols: [1] }, null)).toBe(false);
    expect(await addDroppedColumns("a", "not json", null)).toBe(false);
  });
});

describe("columns of another sheet", () => {
  it("become linked curves on that sheet's X (a live graph), in one undo step", async () => {
    expect(await addDroppedColumns("a", { datasetId: "b", cols: [1] }, null, "w1")).toBe(true);
    expect(graph()?.linkedCurves?.map((c) => [c.datasetId, c.yKey])).toEqual([["a", 0], ["b", 1]]);
    expect(st().plotWindows[0].datasetId).toBe(graph()!.id);
    expect(st().seriesStyles[1]).toEqual({ width: 0, marker: true });
    expect(hist()).toEqual(["add columns to graph"]);
    st().undo();
    expect(graph()).toBeUndefined();
    expect(st().plotWindows[0].datasetId).toBe("a");
  });
  it("the left title lists only the left curves once the new ones go to the right axis", async () => {
    // the graph's auto Y title is its curves' quantities; it once listed the right-hand ones too ("A, P, Q")
    expect(await addDroppedColumns("a", { datasetId: "b", cols: [0, 1] }, "y2", "w1")).toBe(true);
    const g = graph()!;
    expect(st().y2Keys).toEqual([1, 2]);
    expect(st().yAxisLabel).toBe(linkedGraphYTitle(g.linkedCurves!.slice(0, 1), st().datasets));
    expect(st().yAxisLabel).toBe("A");
    st().undo();
    expect(st().yAxisLabel).toBe("");
  });
  it("dropping on a live graph appends to it; Y2 lands on the right axis; X is refused", async () => {
    await addDroppedColumns("a", { datasetId: "b", cols: [0] }, null, "w1");
    const g = graph()!.id;
    expect(await addDroppedColumns(g, { datasetId: "b", cols: [1] }, "y2")).toBe(true);
    expect(graph()!.linkedCurves).toHaveLength(3);
    expect(st().y2Keys).toEqual([2]);
    st().undo();
    expect(graph()!.linkedCurves).toHaveLength(2);
    expect(st().y2Keys).toBeNull();
    expect(await addDroppedColumns(g, { datasetId: "b", cols: [1] }, "x")).toBe(false);
    expect(useToasts.getState().toasts.at(-1)?.msg).toMatch(/can't set/);
    expect(await addDroppedColumns(g, { datasetId: "b", cols: [0] }, null)).toBe(false); // already drawn
  });
});

it("decodeColumns accepts only its own payload", () => {
  expect(decodeColumns(JSON.stringify({ datasetId: "a", cols: [1] }))).toEqual({ datasetId: "a", cols: [1] });
  expect(decodeColumns(JSON.stringify({ datasetId: "a", cols: ["x"] }))).toBeNull();
  expect(decodeColumns("")).toBeNull();
});
