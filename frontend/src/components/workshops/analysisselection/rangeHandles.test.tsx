// The range handles on the REAL plot (a uPlot built by buildOpts with the tool-dock chunk loaded): the grip tabs on a
// committed range's edges and the move bar, for any range tool (Curve Fit here, whatever the model). A drag shows in
// the boxes and marks the fit out of date as it goes, writes nothing until release, then is ONE step of the tool's
// own undo; Esc drops it; a log or reversed X axis maps through uPlot's own scale; nothing refits by itself.

import { act, render, renderHook, screen } from "@testing-library/react";
import uPlot from "uplot";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

vi.hoisted(() => {
  class NoopPath extends (globalThis as unknown as { Path2D: new () => object }).Path2D {
    moveTo() {}
    lineTo() {}
    addPath() {}
    rect() {}
    arc() {}
    closePath() {}
    bezierCurveTo() {}
  }
  (globalThis as { Path2D?: unknown }).Path2D = NoopPath;
  const mq = { matches: false, addListener() {}, removeListener() {}, addEventListener() {}, removeEventListener() {} };
  window.matchMedia ??= (() => mq) as unknown as typeof window.matchMedia;
});

import { loadToolPlugins } from "../../../lib/axisExtrasHook";
import { cancelActiveGesture } from "../../../lib/gestureCancel";
import type { PlotPayload } from "../../../lib/plotdata";
import { regionDecorSettled } from "../../../lib/regionDecorLoader";
import type { Dataset } from "../../../lib/types";
import { buildOpts } from "../../../lib/uplotOpts";
import { orientTurnSettled } from "../../../lib/uplotOrient";
import { seedAnalysisSelection, useAnalysisSelection } from "../../../store/analysisSelection";
import { useRangeDrag } from "../../../store/rangeDragLive";
import { useRangeEdgeUndo, undoRangeEdgeMove } from "../../../store/rangeEdgeMove";
import { useRangeEdges } from "../../../store/rangeEdges";
import { useApp } from "../../../store/useApp";
import { useDrawnRefLines, useRefLineMove } from "../../Stage/useStageOverlays";
import AnalysisRangeSection from "./AnalysisRangeSection";

const X = Array.from({ length: 41 }, (_, i) => i + 1); // 1..41 (positive: also a log axis)
const Y = X.map((x) => Math.exp(-(((x - 12) / 2) ** 2)));
const DS: Dataset = { id: "d1", name: "x.dat", data: { time: X, values: Y.map((y) => [y]), labels: ["I"], units: [""], metadata: {} } };
const payload: PlotPayload = { data: [X, Y] as PlotPayload["data"], series: [{ label: "I", unit: "" }], xLabel: "x", xUnit: "" };

const live: uPlot[] = [];
const tick = () => new Promise((r) => setTimeout(r, 0));
const range = () => useAnalysisSelection.getState().selection?.items[0]?.range ?? useAnalysisSelection.getState().parked.curvefit?.items[0]?.range;

async function plot(extra: Partial<Parameters<typeof buildOpts>[1]> = {}): Promise<uPlot> {
  const lines = renderHook(() => useDrawnRefLines<{ id: string; axis: "x"; value: number }>([], "d1")).result.current;
  const move = renderHook(() => useRefLineMove()).result.current;
  const opts = buildOpts(payload, {
    width: 600, height: 400, xScale: "linear", yScale: "linear", tool: "pointer", onReadout: vi.fn(),
    linearPaths: uPlot.paths.linear!(), refLines: lines, onRefLineMove: move, ...extra,
  });
  const u = new uPlot(opts, payload.data, document.body.appendChild(document.createElement("div")));
  live.push(u);
  await tick();
  const [w, h] = [u.bbox.width, u.bbox.height];
  Object.defineProperty(u.over, "clientWidth", { value: w });
  Object.defineProperty(u.over, "clientHeight", { value: h });
  const box = { left: 0, top: 0, right: w, bottom: h, width: w, height: h, x: 0, y: 0 };
  u.over.getBoundingClientRect = () => ({ ...box, toJSON: () => box });
  return u;
}

const press = (u: uPlot, x: number, y: number) => act(() => { u.over.dispatchEvent(new MouseEvent("mousedown", { button: 0, clientX: x, clientY: y, bubbles: true, cancelable: true })); });
const moveTo = (x: number, y: number) => act(() => { document.dispatchEvent(new MouseEvent("mousemove", { clientX: x, clientY: y })); });
const release = (x: number, y: number) => act(() => { document.dispatchEvent(new MouseEvent("mouseup", { clientX: x, clientY: y })); });
const px = (u: uPlot, v: number) => u.valToPos(v, "x");

beforeAll(async () => {
  await Promise.all([loadToolPlugins(), orientTurnSettled, regionDecorSettled]);
});
afterEach(() => live.splice(0).forEach((u) => u.destroy()));
beforeEach(() => {
  useAnalysisSelection.setState({ toolId: null, selection: null, parked: {}, offeredRanges: {} });
  useRangeEdges.setState({ focused: null, byTool: {}, moveEdge: null, moveRange: null });
  useRangeEdgeUndo.setState({ byTool: {} });
  useRangeDrag.setState({ live: null, handled: false });
  useApp.setState({ datasets: [DS], activeId: "d1", xKey: null, yKeys: [0], seriesOrder: null, errKeys: {}, xLim: null, exchangeXY: false, plotTool: "pointer", refLines: [], status: "" });
});

/** The range section open on [10, 30] (the box values the drag must follow). */
function open() {
  seedAnalysisSelection("curvefit", "tool-default");
  render(<AnalysisRangeSection toolId="curvefit" active={DS} noun="Fit range" testId="cf-fit-range" />);
  act(() => { useAnalysisSelection.getState().updateItem("d1", { range: { lo: 10, hi: 30, source: "typed" }, rowRange: null }, "curvefit"); });
  act(() => { screen.getByTestId("cf-fit-range").click(); });
}

describe("range handles", () => {
  it("an edge drag shows in the boxes and as live state, writes nothing until release, then is one undo step", async () => {
    open();
    const u = await plot();
    expect(useRangeDrag.getState().handled).toBe(true);
    press(u, px(u, 10), 200);
    moveTo(px(u, 14), 200);
    expect(useRangeDrag.getState().live).toMatchObject({ toolId: "curvefit", hi: 30 });
    expect(useRangeDrag.getState().live!.lo).toBeCloseTo(14, 0);
    expect(screen.getByLabelText("X from")).toHaveValue(useRangeDrag.getState().live!.lo);
    expect(range()).toMatchObject({ lo: 10, hi: 30 }); // not written yet
    release(px(u, 14), 200);
    expect(useRangeDrag.getState().live).toBeNull();
    expect(range()!.lo).toBeCloseTo(14, 0);
    expect(range()!.source).toBe("dragged");
    expect(useRangeEdgeUndo.getState().byTool.curvefit).toHaveLength(1);
    act(() => undoRangeEdgeMove("curvefit"));
    expect(range()).toMatchObject({ lo: 10, hi: 30 });
  });

  it("the grip bar moves the whole range, keeping its width on a linear axis", async () => {
    open();
    const u = await plot();
    press(u, px(u, 20), 6);
    moveTo(px(u, 25), 6);
    release(px(u, 25), 6);
    const r = range()!;
    expect(r.lo).toBeCloseTo(15, 0);
    expect(r.hi).toBeCloseTo(35, 0);
    expect(useRangeEdgeUndo.getState().byTool.curvefit).toHaveLength(1);
  });

  it("Esc drops the drag: the range, the boxes and the undo stack are untouched", async () => {
    open();
    const u = await plot();
    press(u, px(u, 30), 200);
    moveTo(px(u, 35), 200);
    expect(useRangeDrag.getState().live).not.toBeNull();
    act(() => { cancelActiveGesture(); });
    release(px(u, 35), 200); // a stray release after the cancel writes nothing
    expect(useRangeDrag.getState().live).toBeNull();
    expect(range()).toMatchObject({ lo: 10, hi: 30 });
    expect(screen.getByLabelText("X to")).toHaveValue(30);
    expect(useRangeEdgeUndo.getState().byTool.curvefit ?? []).toHaveLength(0);
  });

  it("a log X axis maps the pointer through the scale (equal pixels are equal decades)", async () => {
    open();
    const u = await plot({ xScale: "log" });
    press(u, px(u, 10), 200);
    moveTo(px(u, 20), 200);
    release(px(u, 20), 200);
    expect(range()!.lo).toBeCloseTo(20, 0);
    expect(range()!.hi).toBe(30);
  });

  it("a reversed X axis: the lower edge still moves to the value under the pointer", async () => {
    open();
    const u = await plot({ xLim: [41, 1], xReversed: true });
    expect(px(u, 10)).toBeGreaterThan(px(u, 30));
    press(u, px(u, 10), 200);
    moveTo(px(u, 14), 200);
    release(px(u, 14), 200);
    expect(range()!.lo).toBeCloseTo(14, 0);
    expect(range()!.hi).toBe(30);
  });

  it("a drag does not refit by itself: the section only holds the new range", async () => {
    open();
    const u = await plot();
    const before = useApp.getState().status;
    press(u, px(u, 10), 200);
    release(px(u, 12), 200);
    expect(useApp.getState().status).not.toBe(before);
    expect(useApp.getState().status).toMatch(/^Fit range: From moved to/);
  });
});
