// A plain graph becoming a live one (a curve or column dropped on it, Layer Contents, Add curve) keeps its curves' axis
// roles: Y2, Y3+, typed legend names, log axes, typed titles. Every entry point, through the real store, with undo / redo.
import { beforeEach, describe, expect, it } from "vitest";

import { appendCurve } from "../lib/plotSelectedTogetherRun";
import type { Dataset } from "../lib/types";
import { addDroppedColumns } from "./columnGraphDrop";
import { moveOrCopyCurve } from "./legendCurveMove";
import { activeLayerCurves, appendCurvesTo } from "./layerContentsApply";
import { useApp } from "./useApp";

const mk = (id: string, labels: string[], units: string[]): Dataset => ({
  id, name: `${id}.csv`,
  data: { time: [0, 1, 2], values: [0, 1, 2].map((i) => labels.map((_l, j) => 10 * j + i + 1)), labels, units, metadata: {} },
});
const app = () => useApp.getState();
let wTwo = "";
let wThree = "";

beforeEach(() => {
  useApp.setState({
    datasets: [mk("two", ["Resistance", "Voltage"], ["ohm", "V"]), mk("three", ["Alpha", "Beta", "Gamma"], ["A", "A", "A"])],
    activeId: "two", selectedIds: [], librarySelection: null, plotWindows: [], focusedWindowId: null, editableFigures: [], pages: [],
    techniqueViewMemory: {}, history: [], future: [], status: "", seriesStyles: {},
  });
  wTwo = app().createWindow("two");
  wThree = app().createWindow("three");
  app().focusWindow(wTwo);
  app().setXKey(null);
  app().setYKeys([0, 1]);
  app().setY2Keys([1]);
});

/** The view the focused window shows now, with the graph it draws. */
const view = () => {
  const s = app();
  return { s, ds: s.datasets.find((d) => d.id === s.activeId)! };
};

function expectKept(title = "Resistance (ohm) / Alpha (A)"): void {
  const { s, ds } = view();
  expect(ds.linkedCurves).toBeDefined();
  expect(ds.linkedCurves![1]).toMatchObject({ datasetId: "two", yKey: 1 });
  expect(s.y2Keys).toEqual([1]);
  expect(s.yAxisLabel).toBe(title);
}

describe("a plain graph becoming live keeps its Y2 curves", () => {
  it("a legend row dragged onto it (move / copy)", async () => {
    app().focusWindow(wThree);
    app().setXKey(null);
    app().setYKeys([0, 1, 2]);
    expect(await moveOrCopyCurve(wThree, 0, wTwo, true)).toBe(true);
    app().focusWindow(wTwo);
    expectKept();
    expect(view().ds.linkedCurves).toHaveLength(3);
    app().undo();
    expect(view().s.y2Keys).toEqual([1]);
    expect(view().ds.id).toBe("two");
    app().redo();
    expect(view().s.y2Keys).toEqual([1]);
  });

  it("a column dropped on the body, and on the right band (new curve joins Y2 too)", async () => {
    expect(await addDroppedColumns("two", { datasetId: "three", cols: [0] }, null, wTwo)).toBe(true);
    expectKept();
    app().undo();
    expect(view().s.y2Keys).toEqual([1]);
    expect(await addDroppedColumns("two", { datasetId: "three", cols: [0] }, "y2", wTwo)).toBe(true);
    expect(view().s.y2Keys).toEqual([1, 2]);
    expect(view().s.yAxisLabel).toBe("Resistance (ohm)");
    app().undo();
    expect(view().s.y2Keys).toEqual([1]);
    app().redo();
    expect(view().s.y2Keys).toEqual([1, 2]);
  });

  it("Layer Contents / Add curve (appendCurvesTo) and appendCurve", () => {
    expect(appendCurvesTo("two", [{ datasetId: "three", xKey: null, yKey: 0, label: "Alpha" }])).toBe(true);
    expectKept();
    app().undo();
    expect(view().ds.linkedCurves).toBeUndefined();
    expect(view().s.y2Keys).toEqual([1]);
    appendCurve("two", { datasetId: "three", xKey: null, yKey: 1, label: "Beta" });
    expectKept("Resistance (ohm) / Beta (A)");
    app().undo();
    app().redo();
    expectKept("Resistance (ohm) / Beta (A)");
  });
});

describe("a plain graph becoming live keeps its axes and names", () => {
  it("log axes, typed titles, the Y2 title and typed legend names", () => {
    app().setYScale("log");
    app().setXScale("log");
    app().setYAxisLabel("Resistance typed");
    app().setY2AxisLabel("Volts typed");
    app().setSeriesLabel(0, "R typed");
    expect(activeLayerCurves()).toHaveLength(2);
    expect(appendCurvesTo("two", [{ datasetId: "three", xKey: null, yKey: 0, label: "Alpha" }])).toBe(true);
    const { s } = view();
    expect(s.yScale).toBe("log");
    expect(s.xScale).toBe("log");
    expect(s.yAxisLabel).toBe("Resistance typed");
    expect(s.y2AxisLabel).toBe("Volts typed");
    expect(s.seriesLabels[0]).toBe("R typed");
    app().undo();
    expect(view().s.yAxisLabel).toBe("Resistance typed");
    expect(view().s.y2Keys).toEqual([1]);
  });

  it("Y3 assignments follow their curve", () => {
    app().setY2Keys(null);
    useApp.setState({ yAxes: [{ lim: null, scale: null, step: null, fmt: null, label: "", color: null }], yAxisOf: { 1: 3 } });
    expect(appendCurvesTo("two", [{ datasetId: "three", xKey: null, yKey: 0, label: "Alpha" }])).toBe(true);
    expect(view().s.yAxisOf).toEqual({ 1: 3 });
    expect(view().s.yAxes).toHaveLength(1);
  });
});
