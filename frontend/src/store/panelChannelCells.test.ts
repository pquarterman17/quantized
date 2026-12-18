// F10: "Panel: grid" over a dataset with several plotted channels is one panel per Y channel, through the real store.
import { beforeEach, describe, expect, it } from "vitest";

import { cellKeys, panelCellCount, sanitizeCellChannels } from "../lib/panelChannelCells";
import { cellChannelList, resolvedCells } from "../lib/panelCells";
import type { Dataset } from "../lib/types";
import { parseWorkspace, serializeWorkspace } from "../lib/workspace";
import { useApp } from "./useApp";

const two = (id: string): Dataset => ({
  id, name: `${id}.csv`,
  data: { time: [1, 2, 3], values: [[0.001, 1000], [0.002, 2500], [0.003, 4000]], labels: ["A", "B"], units: ["", ""], metadata: {} },
});
const one = (id: string): Dataset => ({
  id, name: `${id}.csv`,
  data: { time: [1, 2, 3], values: [[1], [2], [3]], labels: ["v"], units: [""], metadata: {} },
});
const win = (id: string) => useApp.getState().plotWindows.find((w) => w.id === id)!;

beforeEach(() => {
  useApp.setState(useApp.getInitialState(), true);
  useApp.setState({ datasets: [two("dy"), one("s"), two("dz")], activeId: "dy", history: [], future: [], status: "" });
});

describe("one panel per Y channel", () => {
  it("lists a two-channel dataset once per channel, each cell drawing one channel", () => {
    const id = useApp.getState().createPanelWindow(["dy"], "grid");
    expect(win(id).panel?.datasetIds).toEqual(["dy", "dy"]);
    const cells = resolvedCells(win(id), useApp.getState().datasets);
    expect(cells.panels.map((p) => p.yKeys)).toEqual([[0], [1]]);
    expect(cellChannelList(win(id), useApp.getState().datasets)).toEqual([0, 1]);
  });

  it("leaves one-channel datasets as one cell and splits only the multi-channel ones", () => {
    const id = useApp.getState().createPanelWindow(["s", "dy"], "row");
    expect(win(id).panel?.datasetIds).toEqual(["s", "dy", "dy"]);
    expect(cellChannelList(win(id), useApp.getState().datasets)).toEqual([null, 0, 1]);
  });

  it("keeps an overlay one entry per dataset (it draws every channel on shared axes)", () => {
    const id = useApp.getState().createPanelWindow(["dy"], "overlay");
    expect(win(id).panel?.datasetIds).toEqual(["dy"]);
    expect(win(id).panel?.cellChannels).toBeUndefined();
  });

  it("counts the cells the commands gate on", () => {
    const ds = useApp.getState().datasets;
    expect(panelCellCount(["dy"], ds, "grid")).toBe(2);
    expect(panelCellCount(["s"], ds, "grid")).toBe(1);
    expect(panelCellCount(["dy"], ds, "overlay")).toBe(1);
  });

  it("removing a sheet drops all its cells and their channels; others keep theirs", () => {
    const id = useApp.getState().createPanelWindow(["dy", "dz"], "grid");
    useApp.getState().removeFromPanel(id, "dy");
    expect(win(id).panel?.datasetIds).toEqual(["dz", "dz"]);
    expect(Object.keys(win(id).panel?.cellChannels ?? {})).toEqual(cellKeys(["dz", "dz"]));
    useApp.getState().removeFromPanel(id, "dz");
    expect(win(id).panel?.cellChannels).toBeUndefined();
  });

  it("reordering sheets keeps each channel with its cell", () => {
    const id = useApp.getState().createPanelWindow(["dy", "s"], "grid"); // dy#0 dy#1 s
    useApp.getState().reorderPanelDatasets(id, 2, 0); // s dy dy
    expect(win(id).panel?.datasetIds).toEqual(["s", "dy", "dy"]);
    expect(cellChannelList(win(id), useApp.getState().datasets)).toEqual([null, 0, 1]);
  });

  it("survives a project file, and a hand-edited bad value is dropped", () => {
    const id = useApp.getState().createPanelWindow(["dy"], "grid");
    const back = parseWorkspace(serializeWorkspace(useApp.getState()));
    expect(back).not.toBeNull();
    expect(sanitizeCellChannels({ "cell:dy#0": 0, "cell:dy#1": -1, "cell:dy#2": 1.5, bad: 1, "cell:x#0": "2" })).toEqual({ "cell:dy#0": 0 });
    expect(sanitizeCellChannels("nope")).toBeUndefined();
    expect(win(id).panel?.cellChannels).toEqual({ "cell:dy#0": 0, "cell:dy#1": 1 });
  });
});
