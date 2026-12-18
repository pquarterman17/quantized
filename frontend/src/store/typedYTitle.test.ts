// A Y axis title the user typed survives adding curves to a plain graph (it becomes a live graph); only the auto title follows.
// Through the real store actions: the column drop bands, Layer Contents / the Channels card add, and a curve moved from another window.
import { beforeEach, describe, expect, it } from "vitest";

import { defaultPlotView, type PlotWindow } from "../lib/plotview";
import { appendCurve } from "../lib/plotSelectedTogetherRun";
import type { Dataset } from "../lib/types";
import { addDroppedColumns } from "./columnGraphDrop";
import { appendCurvesTo } from "./layerContentsApply";
import { moveOrCopyCurve } from "./legendCurveMove";
import { useToasts } from "./toasts";
import { useApp } from "./useApp";

const sheet = (id: string, labels: string[], units: string[]): Dataset => ({
  id, name: `S${id}`,
  data: { time: [0, 1, 2], values: [0, 1, 2].map((r) => labels.map((_, c) => r + c)), labels, units, metadata: {} },
});
const win = (id: string, datasetId: string): PlotWindow => ({
  id, kind: "plot", title: "", datasetId, geometry: { x: 0, y: 0, w: 400, h: 300 }, z: 0,
  winState: "normal", view: defaultPlotView(), bg: "theme", linkGroup: null, pinned: false,
});
const st = () => useApp.getState();
const TYPED = "My own title";

beforeEach(() => {
  useToasts.setState({ toasts: [] });
  useApp.setState({
    ...defaultPlotView(),
    datasets: [sheet("a", ["A", "B"], ["V", "V"]), sheet("b", ["P", "Q"], ["T", "T"])],
    activeId: "a", plotWindows: [win("w1", "a"), win("w2", "b")], focusedWindowId: "w1", history: [], future: [],
    yKeys: [0], yAxisLabel: TYPED,
  });
});

describe("a typed Y title survives a plain graph becoming a live one", () => {
  it("a column dropped on the right (Y2) band", async () => {
    expect(await addDroppedColumns("a", { datasetId: "b", cols: [1] }, "y2", "w1")).toBe(true);
    expect(st().datasets.some((d) => d.linkedCurves)).toBe(true);
    expect(st().yAxisLabel).toBe(TYPED);
  });
  it("a column dropped on the left band", async () => {
    expect(await addDroppedColumns("a", { datasetId: "b", cols: [1] }, "y", "w1")).toBe(true);
    expect(st().yAxisLabel).toBe(TYPED);
  });
  it("Layer Contents / the Channels card add", () => {
    expect(appendCurvesTo("a", [{ datasetId: "b", xKey: null, yKey: 1, label: "Q" }])).toBe(true);
    expect(st().yAxisLabel).toBe(TYPED);
    appendCurve(st().activeId!, { datasetId: "a", xKey: null, yKey: 1, label: "B" }); // then onto the live graph: still kept
    expect(st().yAxisLabel).toBe(TYPED);
  });
  it("a curve moved from another window", async () => {
    st().focusWindow("w2");
    expect(await moveOrCopyCurve("w2", 1, "w1", true)).toBe(true);
    expect(st().datasets.some((d) => d.linkedCurves)).toBe(true);
    expect(st().yAxisLabel).toBe(TYPED);
  });
  it("an auto (empty) title still follows the quantities plotted", async () => {
    useApp.setState({ yAxisLabel: "" });
    await addDroppedColumns("a", { datasetId: "b", cols: [1] }, "y", "w1");
    expect(st().yAxisLabel).not.toBe("");
  });
});
