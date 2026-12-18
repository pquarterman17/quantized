// Move / copy a curve from the focused plot window onto another window's graph: ONE undo step (the real store).
import { beforeEach, describe, expect, it } from "vitest";

import { drawnCurves } from "../lib/plotSelectedTogetherRun";
import type { Dataset } from "../lib/types";
import { moveOrCopyCurve } from "./legendCurveMove";
import { useApp } from "./useApp";

const mk = (id: string, labels: string[]): Dataset => ({
  id, name: `${id}.dat`,
  data: { time: [0, 1, 2], values: [0, 1, 2].map((i) => labels.map((_l, j) => 10 * j + i)), labels, units: labels.map(() => ""), metadata: {} },
});
const app = () => useApp.getState();
let w1 = "";
let w2 = "";

beforeEach(() => {
  useApp.setState({ datasets: [mk("d1", ["A", "B", "C"]), mk("d2", ["X", "Y"])], activeId: "d1", selectedIds: [], librarySelection: null, plotWindows: [], focusedWindowId: null, editableFigures: [], pages: [], techniqueViewMemory: {}, history: [], future: [], status: "", seriesStyles: {} });
  w1 = app().createWindow("d1");
  w2 = app().createWindow("d2");
  app().focusWindow(w1);
  app().setXKey(null);
  app().setYKeys([0, 1, 2]);
});

const drawnIn = (windowId: string): string[] => {
  app().focusWindow(windowId);
  const s = app();
  const ds = s.datasets.find((d) => d.id === s.activeId)!;
  return (ds.linkedCurves ?? drawnCurves(ds)).map((c) => `${c.datasetId}:${c.yKey}`);
};

describe("moveOrCopyCurve", () => {
  it("a copy adds the curve to the target and keeps the source, in one undo step", async () => {
    const before = app().history.length;
    expect(await moveOrCopyCurve(w1, 1, w2, true)).toBe(true);
    expect(app().history.length).toBe(before + 1);
    const target = drawnIn(w2);
    expect(target).toContain("d1:1");
    expect(drawnIn(w1)).toEqual(["d1:0", "d1:1", "d1:2"]);
    app().focusWindow(w2);
    app().undo();
    expect(drawnIn(w2)).not.toContain("d1:1");
    expect(app().history.length).toBe(before);
  });

  it("a move also takes it off the source; undo restores both, redo repeats both", async () => {
    const before = app().history.length;
    expect(await moveOrCopyCurve(w1, 1, w2, false)).toBe(true);
    expect(app().history.length).toBe(before + 1);
    expect(drawnIn(w1)).toEqual(["d1:0", "d1:2"]);
    expect(drawnIn(w2)).toContain("d1:1");
    app().undo();
    expect(drawnIn(w1)).toEqual(["d1:0", "d1:1", "d1:2"]);
    expect(drawnIn(w2)).not.toContain("d1:1");
    app().redo();
    expect(drawnIn(w1)).toEqual(["d1:0", "d1:2"]);
    expect(drawnIn(w2)).toContain("d1:1");
  });

  it("refuses to move the only curve of a graph, and changes nothing", async () => {
    app().setYKeys([1]);
    const before = app().history.length;
    expect(await moveOrCopyCurve(w1, 1, w2, false)).toBe(false);
    expect(app().history.length).toBe(before);
  });

  it("onto a panel window's cell, the curve becomes a new panel cell right after it; a move also leaves the source; one undo step", async () => {
    const pw = app().createPanelWindow(["d2"], "grid");
    app().focusWindow(w1);
    const panel = () => app().plotWindows.find((w) => w.id === pw)!.panel!;
    const cellsBefore = panel().datasetIds.length;
    const before = app().history.length;
    expect(await moveOrCopyCurve(w1, 1, pw, false, 0)).toBe(true);
    expect(app().history.length).toBe(before + 1);
    expect(panel().datasetIds[1]).toBe("d1");
    expect(panel().cellChannels?.[1]).toBe(1);
    expect(panel().datasetIds).toHaveLength(cellsBefore + 1);
    expect(drawnIn(w1)).toEqual(["d1:0", "d1:2"]);
    app().focusWindow(w1);
    app().undo();
    expect(panel().datasetIds).toHaveLength(cellsBefore);
    expect(drawnIn(w1)).toEqual(["d1:0", "d1:1", "d1:2"]);
  });
});
