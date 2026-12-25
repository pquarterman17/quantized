import { beforeEach, describe, expect, it } from "vitest";

import { spatialComposition } from "../lib/composition";
import type { SpatialPanel } from "../lib/multipanel";
import { panelRangeKey } from "../lib/panelKey";
import { commitSpatialAxis, commitViewAxis, viewDomain } from "./axisGestureCommit";
import { useApp } from "./useApp";

const held = { xLim: [0, 10], yLim: [-1, 1], y2Lim: [5, 6] } as { xLim: [number, number]; yLim: [number, number]; y2Lim: [number, number] };
const s = () => useApp.getState();

describe("commitViewAxis", () => {
  beforeEach(() => useApp.setState({ xLim: null, yLim: null, y2Lim: null, xStep: null, yStep: 2, xScale: "linear", yScale: "log", history: [], future: [], viewHistory: [], viewFuture: [] }));

  it("is one undo step and one Back-view step; undo returns the axis to auto", () => {
    commitViewAxis("y", [2, 3], "pan", held);
    expect(s().yLim).toEqual([2, 3]);
    expect(s().xLim).toBeNull();
    expect(s().history.map((h) => h.label)).toEqual(["pan Y axis"]);
    expect(s().viewHistory).toHaveLength(1);
    s().undo();
    expect(s().yLim).toBeNull();
    expect(s().yStep).toBe(2);
    s().redo();
    expect(s().yLim).toEqual([2, 3]);
  });

  it("is one step in both stacks: undo leaves no Back-view step, and Back view leaves nothing to undo", () => {
    const stacks = () => [s().history.length, s().future.length, s().viewHistory.length, s().viewFuture.length];
    commitViewAxis("x", [1, 2], "zoom", held);
    s().undo();
    expect(stacks()).toEqual([0, 1, 0, 1]);
    s().redo();
    expect(stacks()).toEqual([1, 0, 1, 0]);
    s().backView();
    expect(s().xLim).toBeNull();
    expect(stacks()).toEqual([0, 1, 0, 1]);
    s().forwardView();
    expect(s().xLim).toEqual([1, 2]);
    expect(stacks()).toEqual([1, 0, 1, 0]);
  });

  it("Back view under a later edit drops the gesture's edit entry too, which would undo nothing", () => {
    commitViewAxis("x", [1, 2], "zoom", held);
    s().setYScale("linear");
    s().backView();
    expect(s().xLim).toBeNull();
    expect(s().history.map((h) => h.label)).not.toContain("zoom X axis");
    s().undo();
    expect(s().yScale).toBe("log");
  });

  it("a later plain zoom drops the gestures' edit entries, so Ctrl+Z has no step that does nothing", () => {
    commitViewAxis("x", [1, 2], "zoom", held);
    commitViewAxis("x", [1.2, 1.8], "zoom", held);
    expect(s().history).toHaveLength(2); // two gestures in a row are both still undoable
    s().setYScale("linear");
    s().recordView({ xLim: s().xLim, yLim: s().yLim }, { xLim: [1.4, 1.6], yLim: s().yLim });
    expect(s().history.map((h) => h.label)).toEqual(["change Y scale"]);
    s().undo();
    expect(s().yScale).toBe("log");
    s().backView();
    s().backView();
    s().forwardView();
    s().forwardView();
    expect(s().xLim).toEqual([1.4, 1.6]);
    expect(s().history).toHaveLength(0);
  });

  it("a plain zoom after an undone gesture leaves no Redo that does nothing", () => {
    commitViewAxis("x", [1, 2], "zoom", held);
    s().undo();
    s().recordView({ xLim: null, yLim: s().yLim }, { xLim: [3, 4], yLim: s().yLim });
    expect([s().history.length, s().future.length]).toEqual([0, 0]);
  });

  it("moving X pins the auto Y axes to what is shown", () => {
    commitViewAxis("x", [1, 2], "zoom", held);
    expect([s().xLim, s().yLim, s().y2Lim]).toEqual([[1, 2], [-1, 1], [5, 6]]);
    expect(s().yStep).toBe(2); // the axis that did not move keeps its tick step
    s().undo();
    expect([s().xLim, s().yLim, s().y2Lim]).toEqual([null, null, null]);
  });

  it("autoscale touches that axis only, and a repeat records nothing", () => {
    useApp.setState({ xLim: [1, 2], yLim: [3, 4] });
    commitViewAxis("x", null, "autoscale", held);
    expect([s().xLim, s().yLim]).toEqual([null, [3, 4]]);
    commitViewAxis("x", null, "autoscale", held);
    expect(s().history).toHaveLength(1);
  });

  it("keeps a reversed (descending) axis reversed", () => {
    useApp.setState({ xLim: [10, 0] });
    commitViewAxis("x", [2, 8], "pan", null);
    expect(s().xLim).toEqual([8, 2]);
  });

  it("asks a log axis for positive values", () => {
    expect([viewDomain("x"), viewDomain("y")]).toEqual(["any", "positive"]);
  });
});

describe("commitSpatialAxis (an imported page's panel)", () => {
  const mk = (id: string, col: number): SpatialPanel => ({
    datasetId: "d", xKey: null, yKeys: [0], xLim: [0, 10], yLim: [0, 1], xLog: false, yLog: false, row: 0, col, sourceFigureIds: [id],
  });
  const PANELS = [mk("a", 0), mk("b", 1)];
  const [A, B] = PANELS.map((p, i) => panelRangeKey(p, i));
  beforeEach(() => {
    useApp.setState(useApp.getInitialState(), true);
    useApp.setState({
      datasets: [{ id: "d", name: "d", data: { time: [1, 2], values: [[1], [2]], labels: ["y"], units: [""], metadata: {} } }],
      composition: spatialComposition(PANELS),
    });
  });

  it("writes that panel only, as one undo step; null returns it to the import's range", () => {
    commitSpatialAxis(B, "y", [0.25, 0.75]);
    expect(s().panelViews).toEqual({ [B]: { yLim: [0.25, 0.75] } });
    expect(s().history).toHaveLength(1);
    expect(commitSpatialAxis(B, "y", null)).toBe("Y axis back to the imported range");
    expect(s().panelViews).toBeUndefined();
    expect(commitSpatialAxis(B, "y", null)).toBe("Y axis already at the imported range");
  });

  it("moves the source of a followed axis, back through the link", () => {
    useApp.setState({ panelViews: { [B]: { links: { x: { to: A, factor: 2, offset: 1 } } } } });
    commitSpatialAxis(B, "x", [3, 5]);
    expect(s().panelViews?.[A]?.xLim).toEqual([1, 2]);
    expect(s().panelViews?.[B]?.xLim).toBeUndefined();
  });
});
