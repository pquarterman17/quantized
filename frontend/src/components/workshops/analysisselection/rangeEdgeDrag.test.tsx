// Dragging a range's edge line on the REAL plot (a uPlot built by buildOpts, the reference-line plugin and the
// Stage's own commit handler useRefLineMove), for Curve Fit and Peaks. The drag must move that edge exactly as
// typing the X value would: the same range on the same selection item, the same refusals, one undo step per drag,
// a status line saying what moved, and no entry in the document's undo history. A row range has no X position, so
// its edges are drawn but cannot be dragged, and say why.

import { act, fireEvent, render, renderHook, screen, waitFor } from "@testing-library/react";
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

import { fitModel } from "../../../lib/api";
import { autoGuess, listFitModels } from "../../../lib/api/curvefit";
import { findPeaks, fitMultiPeak, fitPeak } from "../../../lib/api/peaks";
import { loadGadgetPlugins, loadToolPlugins } from "../../../lib/axisExtrasHook";
import type { PlotPayload } from "../../../lib/plotdata";
import { regionDecorSettled } from "../../../lib/regionDecorLoader";
import type { Dataset } from "../../../lib/types";
import { buildOpts } from "../../../lib/uplotOpts";
import { orientTurnSettled } from "../../../lib/uplotOrient";
import { dataToPx } from "../../../lib/uplotPointerPx";
import { ROW_EDGE_HINT } from "../../../lib/uplotRegionShades";
import { useAnalysisSelection } from "../../../store/analysisSelection";
import { useRangeEdges } from "../../../store/rangeEdges";
import { useApp } from "../../../store/useApp";
import { useDrawnRefLines, useRefLineMove } from "../../Stage/useStageOverlays";
import CurveFitPanel from "../curvefit/CurveFitPanel";
import PeaksPanel from "../peaks/PeaksPanel";
import { useRangeEdgeUndo } from "../../../store/rangeEdgeMove";

vi.mock("../../../lib/api", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../../../lib/api")>()),
  fitModel: vi.fn(), fetchBookData: vi.fn(), reportEmit: vi.fn(),
}));
vi.mock("../../../lib/api/curvefit", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../../../lib/api/curvefit")>()),
  autoGuess: vi.fn(), listFitModels: vi.fn(), bootstrapFit: vi.fn(),
}));
vi.mock("../../../lib/api/peaks", () => ({ findPeaks: vi.fn(), fitMultiPeak: vi.fn(), fitPeak: vi.fn() }));
vi.mock("../../overlays/ParamDialog", () => ({ askParams: vi.fn() }));

const X = Array.from({ length: 41 }, (_, i) => i); // rows 1..41, X 0..40
const Y = X.map((x) => Math.exp(-(((x - 12) / 2) ** 2)) + 0.5 * Math.exp(-(((x - 30) / 2) ** 2)));
const DS: Dataset = { id: "d1", name: "x.dat", data: { time: X, values: Y.map((y) => [y]), labels: ["I"], units: [""], metadata: {} } };
const payload: PlotPayload = { data: [X, Y] as PlotPayload["data"], series: [{ label: "I", unit: "" }], xLabel: "x", xUnit: "" };

const live: uPlot[] = [];
const tick = () => new Promise((r) => setTimeout(r, 0));
const inRange = (lo: number, hi: number) => X.filter((x) => x >= lo && x <= hi);

/** The Stage's own pieces over a real uPlot: the lines `useDrawnRefLines` hands the plot, `useRefLineMove` as the drag commit. */
async function plot(): Promise<uPlot> {
  const lines = renderHook(() => useDrawnRefLines<{ id: string; axis: "x"; value: number }>([], "d1")).result.current;
  const move = renderHook(() => useRefLineMove()).result.current;
  const opts = buildOpts(payload, {
    width: 600, height: 400, xScale: "linear", yScale: "linear", tool: "pointer", onReadout: vi.fn(),
    linearPaths: uPlot.paths.linear!(), refLines: lines, onRefLineMove: move,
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

/** Press on the plot at data X `from`, move and release at `to` (pointer events on the plot's own overlay). */
function drag(u: uPlot, from: number, to: number): MouseEvent {
  const [ax, ay] = dataToPx(u, from, 0.5, "y");
  const [bx, by] = dataToPx(u, to, 0.5, "y");
  const down = new MouseEvent("mousedown", { button: 0, clientX: ax, clientY: ay, bubbles: true, cancelable: true });
  act(() => {
    u.over.dispatchEvent(down);
    document.dispatchEvent(new MouseEvent("mousemove", { clientX: bx, clientY: by }));
    document.dispatchEvent(new MouseEvent("mouseup", { clientX: bx, clientY: by }));
  });
  return down;
}

const edgeValues = () => {
  const { focused, byTool } = useRangeEdges.getState();
  return focused && byTool[focused] ? byTool[focused].lines.map((l) => `${l.id}=${l.value}`) : [];
};
const type = (name: string, value: string) => fireEvent.change(screen.getByLabelText(name), { target: { value } });
const status = () => useApp.getState().status;
const rangeOf = (tool: string) => {
  const s = useAnalysisSelection.getState();
  return (s.toolId === tool ? s.selection : s.parked[tool])?.items[0];
};

beforeAll(async () => {
  await Promise.all([loadToolPlugins(), loadGadgetPlugins(), orientTurnSettled, regionDecorSettled]);
});
afterEach(() => live.splice(0).forEach((u) => u.destroy()));
beforeEach(() => {
  vi.clearAllMocks();
  useAnalysisSelection.setState({ toolId: null, selection: null, parked: {}, offeredRanges: {} });
  useRangeEdges.setState({ focused: null, byTool: {}, moveEdge: null });
  useRangeEdgeUndo.setState({ byTool: {} });
  vi.mocked(listFitModels).mockResolvedValue({
    models: [{ name: "Lorentzian", category: "Peak", paramNames: ["A", "x₀", "γ"], nParams: 3, p0: [1, 0, 1], lb: [], ub: [] }],
  });
  vi.mocked(fitModel).mockImplementation(async (req) => ({
    params: [1, 20, 2], errors: [0.1, 1, 1], R2: 0.98, chiSqRed: 1, nPoints: req.x.length, nFree: 3,
    yFit: req.x.map(() => 0), residuals: req.x.map((_, i) => (i % 2 ? 1 : -1) * 0.01 * ((i % 3) + 1)),
  }));
  vi.mocked(autoGuess).mockResolvedValue({ p0: [1, 0] } as Awaited<ReturnType<typeof autoGuess>>);
  vi.mocked(findPeaks).mockResolvedValue({ peaks: [], background: [] });
  vi.mocked(fitMultiPeak).mockResolvedValue({ peaks: [], bgCoeffs: [0, 0], R2: 1, rmse: 0, nPoints: 0, nPeaks: 0, model: "Lorentzian" } as never);
  vi.mocked(fitPeak).mockResolvedValue({ success: false } as never);
  useApp.setState({
    datasets: [DS], activeId: "d1", xKey: null, yKeys: [0], seriesOrder: null, errKeys: {}, xLim: null, exchangeXY: false,
    fitOverlay: null, peakOverlay: null, curveFitOpen: true, peaksOpen: true, plotTool: "pointer", regionPicked: null,
    qfitRoi: null, qfitRoiFor: null, integral: null, selection: null, annotations: [], refLines: [], history: [], future: [], reports: [], status: "",
  });
});

describe("dragging an edge of Curve Fit's fit range", () => {
  async function open() {
    render(<CurveFitPanel />);
    await screen.findAllByRole("option", { name: /^Lorentzian/ });
    fireEvent.change(screen.getByRole("combobox", { name: /model/i }), { target: { value: "Lorentzian" } });
    fireEvent.click(screen.getByTestId("cf-fit-range"));
  }
  const fittedX = (): number[] => vi.mocked(fitModel).mock.calls.at(-1)![0].x;
  const fit = () => act(async () => { fireEvent.click(screen.getByRole("button", { name: "Fit" })); });

  it("moves that edge as typing does: the box, the header, the fit's rows, the edge line, the status line", async () => {
    await open();
    type("X from", "10");
    type("X to", "30");
    expect(edgeValues()).toEqual(["__fit-range-lo=10", "__fit-range-hi=30"]);
    const historyBefore = useApp.getState().history.length;
    drag(await plot(), 10, 15);
    const dragged = rangeOf("curvefit")!.range!;
    expect(dragged.lo).toBeCloseTo(15, 0);
    expect(dragged.hi).toBe(30);
    expect(dragged.source).toBe("dragged");
    expect(screen.getByLabelText("X from")).toHaveValue(dragged.lo);
    expect(screen.getByLabelText("X to")).toHaveValue(30);
    expect(screen.getByTestId("cf-fit-range")).toHaveTextContent(`Fit range: X ${dragged.lo} – 30 (dragged)`);
    expect(status()).toBe(`Fit range: From moved to ${dragged.lo} (was 10)`);
    expect(useApp.getState().history.length).toBe(historyBefore); // a range is a tool setting, not a document edit
    expect(edgeValues()).toEqual([`__fit-range-lo=${dragged.lo}`, "__fit-range-hi=30"]);
    await fit();
    expect(fittedX()).toEqual(inRange(dragged.lo, 30)); // the fit reads exactly the dragged subset
    // Typing that same number lands on the same range (only the source label differs).
    type("X from", "10");
    type("X from", String(dragged.lo));
    expect(rangeOf("curvefit")!.range).toEqual({ lo: dragged.lo, hi: 30, source: "typed" });
  });

  it("one drag is one undo step: the button puts the range back as it was and says so", async () => {
    await open();
    type("X from", "10");
    type("X to", "30");
    drag(await plot(), 30, 25);
    drag(await plot(), 10, 5);
    expect(useRangeEdgeUndo.getState().byTool.curvefit).toHaveLength(2);
    const [lo, hi] = [rangeOf("curvefit")!.range!.lo, rangeOf("curvefit")!.range!.hi];
    expect(lo).toBeCloseTo(5, 0);
    expect(hi).toBeCloseTo(25, 0);
    fireEvent.click(screen.getByRole("button", { name: "Undo edge move" }));
    expect(rangeOf("curvefit")!.range).toMatchObject({ lo: 10, hi });
    expect(status()).toContain("Range edge move undone");
    fireEvent.click(screen.getByRole("button", { name: "Undo edge move" }));
    expect(rangeOf("curvefit")!.range).toMatchObject({ lo: 10, hi: 30 });
    expect(screen.queryByRole("button", { name: "Undo edge move" })).toBeNull();
  });

  it("an edge dragged past the other is refused with the typed range's own reason: nothing moves, no undo step", async () => {
    await open();
    type("X from", "10");
    type("X to", "30");
    drag(await plot(), 30, 5);
    expect(rangeOf("curvefit")!.range).toMatchObject({ lo: 10, hi: 30 });
    expect(status()).toMatch(/^Fit range not moved: The fit range's From \(10\) must be below its To \(/);
    expect(useRangeEdgeUndo.getState().byTool.curvefit ?? []).toHaveLength(0);
    expect(screen.queryByRole("button", { name: "Undo edge move" })).toBeNull();
  });

  it("a row range's edge lines are drawn but cannot be dragged, and the plot says why", async () => {
    await open();
    fireEvent.click(screen.getByRole("button", { name: "Rows" }));
    type("Row from", "6");
    type("Row to", "16");
    expect(edgeValues()).toEqual(["__fit-range-rows-lo=5", "__fit-range-rows-hi=15"]);
    const u = await plot();
    const down = drag(u, 5, 9);
    expect(down.defaultPrevented).toBe(false); // not grabbed: the press stays a box zoom
    expect(rangeOf("curvefit")).toMatchObject({ rowRange: { from: 5, to: 15 }, range: null });
    expect(edgeValues()).toEqual(["__fit-range-rows-lo=5", "__fit-range-rows-hi=15"]);
    const [hx, hy] = dataToPx(u, 5, 0.5, "y");
    u.over.dispatchEvent(new MouseEvent("mousemove", { clientX: hx, clientY: hy, bubbles: true }));
    expect(u.over.title).toBe(ROW_EDGE_HINT);
    expect(u.over.style.cursor).toBe("");
    const [fx, fy] = dataToPx(u, 25, 0.5, "y");
    u.over.dispatchEvent(new MouseEvent("mousemove", { clientX: fx, clientY: fy, bubbles: true }));
    expect(u.over.title).toBe("");
  });

  it("with X and Y exchanged the plot's horizontal axis is not X: no edge lines are drawn, nothing to drag", async () => {
    useApp.setState({ exchangeXY: true });
    await open();
    type("X from", "10");
    type("X to", "30");
    expect(edgeValues()).toEqual([]);
    const u = await plot();
    expect(drag(u, 10, 15).defaultPrevented).toBe(false);
    expect(rangeOf("curvefit")!.range).toMatchObject({ lo: 10, hi: 30 });
  });

  it("a user's own reference line still drags and still records its one undo entry", async () => {
    useApp.setState({ refLines: [{ id: "mine", axis: "x", value: 20 }] });
    await open();
    type("X from", "10");
    type("X to", "30");
    const u = await plot();
    // The plot here carries only the edges (as the Stage's own list would carry both); the user's line goes to updateRefLine.
    const move = renderHook(() => useRefLineMove()).result.current;
    act(() => move("mine", 22));
    expect(useApp.getState().refLines[0].value).toBe(22);
    expect(useApp.getState().history.at(-1)?.label).toBe("move reference line");
    expect(u).toBeTruthy();
    expect(rangeOf("curvefit")!.range).toMatchObject({ lo: 10, hi: 30 });
  });
});

describe("dragging an edge of Peaks' range", () => {
  it("moves the Peaks range and the finder reads exactly the dragged subset", async () => {
    render(<PeaksPanel />);
    await screen.findByTestId("peaks-range");
    fireEvent.click(screen.getByTestId("peaks-range"));
    type("X from", "8");
    type("X to", "34");
    await waitFor(() => expect(vi.mocked(findPeaks).mock.calls.at(-1)![0].x).toEqual(inRange(8, 34)));
    drag(await plot(), 34, 28);
    const dragged = rangeOf("peaks")!.range!;
    expect(dragged.hi).toBeCloseTo(28, 0);
    expect(status()).toBe(`Peak range: To moved to ${dragged.hi} (was 34)`);
    expect(screen.getByTestId("peaks-range")).toHaveTextContent(`Peak range: X 8 – ${dragged.hi} (dragged)`);
    await waitFor(() => expect(vi.mocked(findPeaks).mock.calls.at(-1)![0].x).toEqual(inRange(8, dragged.hi)));
    fireEvent.click(screen.getByRole("button", { name: "Undo edge move" }));
    await waitFor(() => expect(vi.mocked(findPeaks).mock.calls.at(-1)![0].x).toEqual(inRange(8, 34)));
    expect(screen.getByTestId("peaks-range")).toHaveTextContent("Peak range: X 8 – 34");
  });
});
