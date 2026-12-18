// A cell's own view settings (`panel.cellViews`, keyed by the sheet's occurrence number) follow their CELL through reorder, the
// header ✕ remove, the split and the merge, through the real store actions, with undo and redo. A merged cell keeps the FIRST
// channel cell's override; the override of a cell that is split goes to its first channel cell.
import { beforeEach, describe, expect, it } from "vitest";

import { cellKey, cellPanelKey } from "../lib/panelCells";
import type { Dataset } from "../lib/types";
import { parseWorkspace, serializeWorkspace } from "../lib/workspace";
import { setPanelChannelSplit } from "./panelChannelSplit";
import { setPanelViews } from "./panelViewSet";
import { useApp } from "./useApp";

const two = (id: string): Dataset => ({
  id, name: `${id}.csv`,
  data: { time: [1, 2, 3], values: [[1, 10], [2, 20], [3, 30]], labels: ["A", "B"], units: ["", ""], metadata: {} },
});
const one = (id: string): Dataset => ({
  id, name: `${id}.csv`,
  data: { time: [1, 2, 3], values: [[1], [2], [3]], labels: ["v"], units: [""], metadata: {} },
});
const st = () => useApp.getState();
const win = (id: string) => st().plotWindows.find((w) => w.id === id)!;
/** Give cell `n` of sheet `sheet` a title override `label` (a view setting of that cell alone). */
const tag = (winId: string, sheet: string, n: number, label: string) => setPanelViews({ [cellPanelKey(winId, cellKey(sheet, n))]: { yAxisLabel: label } }, "tag");
/** The overrides as `{ key: label }`. */
const tags = (id: string) => Object.fromEntries(Object.entries(win(id).panel?.cellViews ?? {}).map(([k, v]) => [k, v.yAxisLabel]));

beforeEach(() => {
  useApp.setState(useApp.getInitialState(), true);
  useApp.setState({ datasets: [two("dy"), one("s"), two("dz")], activeId: "dy", history: [], future: [], status: "" });
});

describe("cell views follow their cell", () => {
  it("through a reorder of the channel cells of one sheet; undo and redo", () => {
    const id = st().createPanelWindow(["dy"], "grid"); // dy[A] dy[B]
    tag(id, "dy", 0, "LA");
    tag(id, "dy", 1, "LB");
    st().reorderPanelDatasets(id, 1, 0); // dy[B] dy[A]
    expect(win(id).panel?.cellChannels).toEqual([1, 0]);
    expect(tags(id)).toEqual({ [cellKey("dy", 0)]: "LB", [cellKey("dy", 1)]: "LA" });
    st().undo();
    expect(tags(id)).toEqual({ [cellKey("dy", 0)]: "LA", [cellKey("dy", 1)]: "LB" });
    st().redo();
    expect(tags(id)).toEqual({ [cellKey("dy", 0)]: "LB", [cellKey("dy", 1)]: "LA" });
  });

  it("through a reorder across sheets", () => {
    const id = st().createPanelWindow(["s", "dy"], "row");
    setPanelChannelSplit(id, true); // s dy[A] dy[B]
    tag(id, "s", 0, "LS");
    tag(id, "dy", 1, "LB");
    st().reorderPanelDatasets(id, 2, 0); // dy[B] s dy[A]
    expect(win(id).panel?.datasetIds).toEqual(["dy", "s", "dy"]);
    expect(tags(id)).toEqual({ [cellKey("s", 0)]: "LS", [cellKey("dy", 0)]: "LB" });
  });

  it("through the header ✕ remove of one cell; undo and redo", () => {
    const id = st().createPanelWindow(["dy", "dz"], "grid");
    setPanelChannelSplit(id, true); // dy[A] dy[B] dz[A] dz[B]
    tag(id, "dy", 0, "L0");
    tag(id, "dy", 1, "L1");
    tag(id, "dz", 0, "L2");
    tag(id, "dz", 1, "L3");
    st().removePanelCell(id, 0); // dy[B] dz[A] dz[B]
    expect(tags(id)).toEqual({ [cellKey("dy", 0)]: "L1", [cellKey("dz", 0)]: "L2", [cellKey("dz", 1)]: "L3" });
    st().undo();
    expect(tags(id)).toEqual({ [cellKey("dy", 0)]: "L0", [cellKey("dy", 1)]: "L1", [cellKey("dz", 0)]: "L2", [cellKey("dz", 1)]: "L3" });
    st().redo();
    expect(tags(id)).toEqual({ [cellKey("dy", 0)]: "L1", [cellKey("dz", 0)]: "L2", [cellKey("dz", 1)]: "L3" });
  });

  it("when a sheet is removed from the window or the workspace", () => {
    const id = st().createPanelWindow(["dy", "dz"], "grid");
    setPanelChannelSplit(id, true);
    tag(id, "dy", 1, "L1");
    tag(id, "dz", 1, "L3");
    st().removeFromPanel(id, "dy");
    expect(tags(id)).toEqual({ [cellKey("dz", 1)]: "L3" });
    st().removeDataset("dz");
    expect(win(id).panel?.cellViews).toBeUndefined();
  });

  it("through the split (the override goes to the first channel cell) and the merge (the first channel cell's is kept); undo and redo", () => {
    const id = st().createPanelWindow(["s", "dy"], "row"); // s dy
    tag(id, "s", 0, "LS");
    tag(id, "dy", 0, "LD");
    setPanelChannelSplit(id, true); // s dy[A] dy[B]
    expect(tags(id)).toEqual({ [cellKey("s", 0)]: "LS", [cellKey("dy", 0)]: "LD" });
    tag(id, "dy", 1, "LB"); // the second channel cell gets its own
    setPanelChannelSplit(id, false); // s dy
    expect(win(id).panel?.datasetIds).toEqual(["s", "dy"]);
    expect(tags(id)).toEqual({ [cellKey("s", 0)]: "LS", [cellKey("dy", 0)]: "LD" }); // LB is dropped, LD kept
    st().undo();
    expect(tags(id)).toEqual({ [cellKey("s", 0)]: "LS", [cellKey("dy", 0)]: "LD", [cellKey("dy", 1)]: "LB" });
    st().redo();
    expect(tags(id)).toEqual({ [cellKey("s", 0)]: "LS", [cellKey("dy", 0)]: "LD" });
  });

  it("a project file keeps the re-keyed overrides, and an old file's occurrence keys open unchanged", () => {
    const id = st().createPanelWindow(["dy"], "grid");
    tag(id, "dy", 0, "LA");
    tag(id, "dy", 1, "LB");
    st().reorderPanelDatasets(id, 1, 0);
    const back = parseWorkspace(serializeWorkspace(st()), { width: 1000, height: 700 });
    const held = back.plotWindows!.find((w) => w.id === id)!.panel!;
    expect(held.cellChannels).toEqual([1, 0]);
    expect(held.cellViews).toEqual({ [cellKey("dy", 0)]: { yAxisLabel: "LB" }, [cellKey("dy", 1)]: { yAxisLabel: "LA" } });
    // a file with no cellChannels (every file before the option) reads its occurrence-keyed views as they were
    const old = JSON.parse(serializeWorkspace(st())) as { plotWindows: { id: string; panel: Record<string, unknown> }[] };
    delete old.plotWindows.find((w) => w.id === id)!.panel.cellChannels;
    const reread = parseWorkspace(JSON.stringify(old), { width: 1000, height: 700 }).plotWindows!.find((w) => w.id === id)!.panel!;
    expect(reread.cellViews).toEqual(held.cellViews);
  });
});
