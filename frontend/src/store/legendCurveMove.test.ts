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

  const styleOfAdded = (): { color?: string; width?: number } | undefined => {
    const st = app();
    const n = (st.datasets.find((d) => d.id === st.activeId)?.linkedCurves ?? []).length;
    return st.seriesStyles[n - 1];
  };

  it("keeps the curve's colour and style, unless the target already draws that colour: then the next free palette colour", async () => {
    app().focusWindow(w1);
    app().setSeriesStyle(1, { width: 3 });
    // B sits in palette slot 2 (--series-2); the target's own curves hold slots 1 and 2 -> taken, so the next free is --series-3
    expect(await moveOrCopyCurve(w1, 1, w2, true)).toBe(true);
    expect(styleOfAdded()).toMatchObject({ color: "--series-3", width: 3 });
  });

  it("keeps an explicit colour as it was when nothing in the target uses it", async () => {
    app().focusWindow(w1);
    app().setSeriesStyle(2, { color: "#ff0000" });
    expect(await moveOrCopyCurve(w1, 2, w2, true)).toBe(true);
    expect(styleOfAdded()?.color).toBe("#ff0000");
  });

  it("a move leaves the other curves of the source in the colours they had", async () => {
    app().focusWindow(w1);
    expect(await moveOrCopyCurve(w1, 0, w2, false)).toBe(true); // A leaves; B (slot 2) and C (slot 3) must not slide to slots 1 and 2
    app().focusWindow(w1);
    expect(app().seriesStyles[1]?.color).toBe("--series-2");
    expect(app().seriesStyles[2]?.color).toBe("--series-3");
  });

  it("onto a panel window's cell, the new cell draws the curve in the colour and style it had, not the palette default", async () => {
    const pw = app().createPanelWindow(["d2"], "grid");
    app().focusWindow(w1);
    app().setSeriesStyle(2, { color: "#ff0000", width: 3 });
    expect(await moveOrCopyCurve(w1, 2, pw, true, 0)).toBe(true);
    const win = app().plotWindows.find((w) => w.id === pw)!;
    const key = Object.keys(win.panel!.cellViews!).find((k) => k.startsWith("cell:d1#"))!;
    expect(win.panel!.cellViews![key].seriesStyles?.[2]).toMatchObject({ color: "#ff0000", width: 3 });
    app().focusWindow(w1);
    app().undo();
    expect(app().plotWindows.find((w) => w.id === pw)!.panel!.cellViews).toBeUndefined();
  });

  it("dropped on a merged cell of the curve's own sheet, nothing is added or taken: the cell already draws it", async () => {
    const pw = app().createPanelWindow(["d1", "d2"], "row"); // two sheets, one cell each: d1's cell draws A, B and C
    app().focusWindow(w1);
    const before = app().history.length;
    const cells = app().plotWindows.find((w) => w.id === pw)!.panel!.datasetIds.length;
    expect(await moveOrCopyCurve(w1, 1, pw, false, 0)).toBe(false);
    expect(app().history.length).toBe(before);
    expect(app().plotWindows.find((w) => w.id === pw)!.panel!.datasetIds).toHaveLength(cells);
    expect(drawnIn(w1)).toEqual(["d1:0", "d1:1", "d1:2"]); // and the source kept its curve
  });

  it("the box reflects the layout: a bound cell beside a merged multi-channel cell is mixed, not on", async () => {
    const { channelSplitState } = await import("../lib/panelChannelOption");
    const pw = app().createPanelWindow(["d1", "d2"], "row");
    const panel = () => app().plotWindows.find((w) => w.id === pw)!.panel!;
    expect(channelSplitState(panel(), app().datasets)).toBe("off");
    app().focusWindow(w2);
    expect(await moveOrCopyCurve(w2, 1, pw, true, 0)).toBe(true); // d2:Y as a bound cell beside d1's merged A, B, C cell
    expect(channelSplitState(panel(), app().datasets)).toBe("mixed");
    const { setPanelChannelSplit } = await import("./panelChannelSplit");
    setPanelChannelSplit(pw, true);
    expect(channelSplitState(panel(), app().datasets)).toBe("on");
  });
});
