// F10: one panel per Y channel, through the real store actions: a window made from ONE dataset is split by default; several datasets
// stay one cell each until the window's "One panel per channel" option is turned on (and back off); removing and reordering move a
// cell WITH its channel; every action is one undo step and redoes; a project file keeps the split.
import { beforeEach, describe, expect, it } from "vitest";

import { cellChannelList, resolvedCells } from "../lib/panelCells";
import { panelCellCount } from "../lib/panelChannelCells";
import { sanitizePanelCells } from "../lib/panelChannelCellsRead";
import type { Dataset } from "../lib/types";
import { parseWorkspace, serializeWorkspace } from "../lib/workspace";
import { setPanelChannelSplit } from "./panelChannelSplit";
import { useApp } from "./useApp";

const two = (id: string): Dataset => ({
  id, name: `${id}.csv`,
  data: { time: [1, 2, 3], values: [[0.001, 1000], [0.002, 2500], [0.003, 4000]], labels: ["A", "B"], units: ["", ""], metadata: {} },
});
const one = (id: string): Dataset => ({
  id, name: `${id}.csv`,
  data: { time: [1, 2, 3], values: [[1], [2], [3]], labels: ["v"], units: [""], metadata: {} },
});
const st = () => useApp.getState();
const win = (id: string) => st().plotWindows.find((w) => w.id === id)!;
const chans = (id: string) => cellChannelList(win(id), st().datasets);
const ids = (id: string) => win(id).panel?.datasetIds;

beforeEach(() => {
  useApp.setState(useApp.getInitialState(), true);
  useApp.setState({ datasets: [two("dy"), one("s"), two("dz")], activeId: "dy", history: [], future: [], status: "" });
});

describe("the default", () => {
  it("one two-channel dataset: one panel per channel, each cell drawing one", () => {
    const id = st().createPanelWindow(["dy"], "grid");
    expect(ids(id)).toEqual(["dy", "dy"]);
    expect(resolvedCells(win(id), st().datasets).panels.map((p) => p.yKeys)).toEqual([[0], [1]]);
    expect(chans(id)).toEqual([0, 1]);
  });

  it("several datasets keep ONE cell each (the default did not change)", () => {
    const id = st().createPanelWindow(["dy", "s", "dz"], "grid");
    expect(ids(id)).toEqual(["dy", "s", "dz"]);
    expect(win(id).panel?.cellChannels).toBeUndefined();
    expect(resolvedCells(win(id), st().datasets).panels).toHaveLength(3);
  });

  it("an overlay is never split, and the gate counts the cells a new window starts with", () => {
    expect(ids(st().createPanelWindow(["dy"], "overlay"))).toEqual(["dy"]);
    const ds = st().datasets;
    expect(panelCellCount(["dy"], ds, "grid")).toBe(2);
    expect(panelCellCount(["s"], ds, "grid")).toBe(1);
    expect(panelCellCount(["dy", "s"], ds, "grid")).toBe(2);
  });
});

describe("the One panel per channel option", () => {
  it("turns on and back off, one undo step each, and redoes", () => {
    const id = st().createPanelWindow(["s", "dy"], "row");
    expect(ids(id)).toEqual(["s", "dy"]);
    setPanelChannelSplit(id, true);
    expect(ids(id)).toEqual(["s", "dy", "dy"]);
    expect(chans(id)).toEqual([null, 0, 1]);
    setPanelChannelSplit(id, false);
    expect(ids(id)).toEqual(["s", "dy"]);
    expect(win(id).panel?.cellChannels).toBeUndefined();
    st().undo();
    expect(ids(id)).toEqual(["s", "dy", "dy"]);
    expect(chans(id)).toEqual([null, 0, 1]);
    st().undo();
    expect(ids(id)).toEqual(["s", "dy"]);
    st().redo();
    expect(chans(id)).toEqual([null, 0, 1]);
    st().redo();
    expect(ids(id)).toEqual(["s", "dy"]);
  });

  it("does nothing when no dataset plots several channels, or for an overlay", () => {
    const id = st().createPanelWindow(["s", "s"], "grid");
    const before = st().history.length;
    setPanelChannelSplit(id, true);
    expect(st().history.length).toBe(before);
    const over = st().createPanelWindow(["dy", "dz"], "overlay");
    setPanelChannelSplit(over, true);
    expect(ids(over)).toEqual(["dy", "dz"]);
  });
});

describe("removing and reordering channel cells", () => {
  it("removing one channel cell removes only that cell; undo and redo restore and repeat it", () => {
    const id = st().createPanelWindow(["dy", "dz"], "grid");
    setPanelChannelSplit(id, true); // dy0 dy1 dz0 dz1
    st().removePanelCell(id, 1);
    expect(ids(id)).toEqual(["dy", "dz", "dz"]);
    expect(chans(id)).toEqual([0, 0, 1]);
    st().undo();
    expect(ids(id)).toEqual(["dy", "dy", "dz", "dz"]);
    expect(chans(id)).toEqual([0, 1, 0, 1]);
    st().redo();
    expect(chans(id)).toEqual([0, 0, 1]);
  });

  it("the sheet's own remove still takes every cell of it", () => {
    const id = st().createPanelWindow(["dy", "dz"], "grid");
    setPanelChannelSplit(id, true);
    st().removeFromPanel(id, "dy");
    expect(ids(id)).toEqual(["dz", "dz"]);
    expect(chans(id)).toEqual([0, 1]);
  });

  it("channel cells of ONE sheet reorder among themselves, each channel moving with its cell; undo and redo", () => {
    const id = st().createPanelWindow(["dy"], "grid"); // dy[A] dy[B]
    st().reorderPanelDatasets(id, 1, 0);
    expect(ids(id)).toEqual(["dy", "dy"]);
    expect(chans(id)).toEqual([1, 0]);
    expect(resolvedCells(win(id), st().datasets).panels.map((p) => p.yKeys)).toEqual([[1], [0]]);
    st().undo();
    expect(chans(id)).toEqual([0, 1]);
    st().redo();
    expect(chans(id)).toEqual([1, 0]);
  });

  it("a channel cell moved across other sheets keeps its channel", () => {
    const id = st().createPanelWindow(["dy", "s"], "grid");
    setPanelChannelSplit(id, true); // dy0 dy1 s
    st().reorderPanelDatasets(id, 0, 2); // dy1 s dy0
    expect(ids(id)).toEqual(["dy", "s", "dy"]);
    expect(chans(id)).toEqual([1, null, 0]);
  });

  it("removing a dataset from the workspace drops its cells and keeps the others' channels", () => {
    const id = st().createPanelWindow(["dy", "s"], "grid");
    setPanelChannelSplit(id, true); // dy0 dy1 s
    st().removeDataset("dy");
    expect(ids(id)).toEqual(["s"]);
    const other = st().createPanelWindow(["dz", "s"], "grid");
    setPanelChannelSplit(other, true); // dz0 dz1 s
    st().removeDataset("s");
    expect(ids(other)).toEqual(["dz", "dz"]);
    expect(chans(other)).toEqual([0, 1]);
  });
});

describe("saved form", () => {
  it("survives a project file; a stale sheet takes its channel with it; bad values are dropped", () => {
    const id = st().createPanelWindow(["dy"], "grid");
    const back = parseWorkspace(serializeWorkspace(st()), { width: 1000, height: 700 });
    expect(back.plotWindows!.find((w) => w.id === id)?.panel?.cellChannels).toEqual([0, 1]);
    const live = new Set(["dy", "dz"]);
    expect(sanitizePanelCells(["dy", "gone", "dz", "dz"], [0, 5, -1, 1.5], live)).toEqual({ datasetIds: ["dy", "dz", "dz"], cellChannels: [0, null, null] });
    expect(sanitizePanelCells(["dy"], "nope", live)).toEqual({ datasetIds: ["dy"] });
  });
});
