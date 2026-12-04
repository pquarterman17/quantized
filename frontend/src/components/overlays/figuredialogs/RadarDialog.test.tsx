// The radar chart through the real stage and popups: the picker's tile switches to it (one undo step) and back, the canvas names
// every spoke in full, a double-click off the polygons opens the options and on a polygon that curve's popup, their fields reach
// the store (`PlotView.chart`, the curve's style), one undo step takes a popup session back, and a sheet that cannot be a radar
// chart says why on the canvas.

import { act, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { applyPlotType } from "../../../lib/figureDialogActions";
import type { Dataset } from "../../../lib/types";
import { useFigureDialog } from "../../../store/figureDialogs";
import { useApp } from "../../../store/useApp";
import PolarStage from "../../Stage/PolarStage";
import FigureDialogs from "./FigureDialogs";

const st = () => useApp.getState();
const NAMES = ["Strength", "Speed", "Magnetic anisotropy energy density", "Cost", "Reliability", "Noise"];
const mk = (n: number): Dataset => ({
  id: "r", name: "radar.dat",
  data: {
    time: Array.from({ length: n }, (_v, k) => k + 1), values: Array.from({ length: n }, (_v, k) => [3 + (k % 5), 8 - (k % 4)]),
    labels: ["Alpha", "Beta"], units: ["", ""], metadata: { x_category_labels: Array.from({ length: n }, (_v, k) => NAMES[k] ?? `S${k}`) },
  },
});

let fills: { text: string; x: number; y: number }[] = [];
const state: Record<string, unknown> = {};
const ctx = new Proxy(state, {
  get: (t, k: string) => (k === "fillText" ? (text: string, x: number, y: number) => fills.push({ text, x, y }) : k === "measureText" ? (s: string) => ({ width: s.length * 7 }) : (t[k] ??= () => undefined)),
  set: (t, k: string, v) => ((t[k] = v), true),
}) as unknown as CanvasRenderingContext2D;
let getContext: typeof HTMLCanvasElement.prototype.getContext;
beforeEach(() => {
  fills = [];
  vi.stubGlobal("ResizeObserver", class { observe() {} unobserve() {} disconnect() {} });
  getContext = HTMLCanvasElement.prototype.getContext;
  HTMLCanvasElement.prototype.getContext = (() => ctx) as never;
  vi.spyOn(HTMLElement.prototype, "clientWidth", "get").mockReturnValue(900);
  vi.spyOn(HTMLElement.prototype, "clientHeight", "get").mockReturnValue(700);
  useFigureDialog.setState({ open: null });
  useApp.setState({ datasets: [mk(6)], activeId: "r", polarMode: true, chart: { kind: "radar" }, polar: undefined, yKeys: null, xKey: null, seriesStyles: {}, seriesLabels: {}, showGrid: true, history: [], future: [], rowRange: undefined, plotTitle: "" });
});
afterEach(() => {
  HTMLCanvasElement.prototype.getContext = getContext;
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

function mount() {
  const view = render(<><PolarStage /><FigureDialogs /></>);
  const host = view.container.querySelector(".qzk-stage > div") as HTMLElement;
  host.getBoundingClientRect = () => ({ left: 0, top: 0, width: 900, height: 700, right: 900, bottom: 700, x: 0, y: 0, toJSON: () => ({}) });
  return { view, host };
}

describe("Radar chart", () => {
  it("names every spoke in full (a long name wraps, it is never cut) and the curves in the legend", () => {
    mount();
    const texts = fills.map((f) => f.text);
    for (const w of ["Strength", "Speed", "Magnetic", "anisotropy energy", "density", "Cost", "Reliability", "Noise", "Alpha", "Beta"]) expect(texts).toContain(w);
  });

  it("a double-click off every polygon opens the options; Apply writes PlotView.chart and one undo step takes the session back", () => {
    const { host } = mount();
    fireEvent.doubleClick(host, { clientX: 20, clientY: 680 });
    expect(screen.getByRole("dialog", { name: "Radar chart" })).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText("Scale"), { target: { value: "own" } });
    fireEvent.change(screen.getByLabelText("Direction"), { target: { value: "ccw" } });
    fireEvent.click(screen.getByRole("button", { name: "Apply" }));
    expect(st().chart).toEqual({ kind: "radar", scale: "own", counterClockwise: true });
    fireEvent.change(screen.getByLabelText("Rings"), { target: { value: "3" } });
    fireEvent.click(screen.getByRole("button", { name: "OK" }));
    expect(st().chart).toEqual({ kind: "radar", scale: "own", counterClockwise: true, rings: 3 });
    act(() => st().undo());
    expect(st().chart).toEqual({ kind: "radar" });
  });

  it("a double-click on a polygon opens THAT curve's popup, and its fields reach the curve's style as one undo step", () => {
    const { host } = mount();
    // spoke 0 is straight up from the centre: walk down that line until a polygon is under the pointer
    let hit = false;
    for (let y = 40; y < 700 && !hit; y += 4) {
      fireEvent.doubleClick(host, { clientX: 450, clientY: y });
      hit = useFigureDialog.getState().open?.kind === "radarCurve";
      if (!hit) useFigureDialog.setState({ open: null });
    }
    expect(hit).toBe(true);
    expect(screen.getByRole("dialog", { name: "Radar curve" })).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText("Line width"), { target: { value: "4" } });
    fireEvent.click(screen.getByLabelText("Show symbols"));
    fireEvent.click(screen.getByLabelText(/Fill the polygon/));
    fireEvent.click(screen.getByRole("button", { name: "OK" }));
    const written = Object.values(st().seriesStyles);
    expect(written).toHaveLength(1);
    expect(written[0]).toMatchObject({ width: 4, marker: true, fill: "under" });
    act(() => st().undo());
    expect(st().seriesStyles).toEqual({});
  });

  it("more than 60 rows draw nothing but the reason", () => {
    useApp.setState({ datasets: [mk(61)] });
    mount();
    expect(fills.map((f) => f.text).join(" ")).toMatch(/at most 60 spokes, and this one has 61 rows/);
  });
});

describe("the plot type picker", () => {
  it("Radar chart turns the radar on in one undo step and Polar turns it off again", () => {
    useApp.setState({ polarMode: false, chart: undefined });
    applyPlotType("radar");
    expect(st().polarMode).toBe(true);
    expect(st().chart).toEqual({ kind: "radar" });
    act(() => st().undo());
    expect(st().polarMode).toBe(false);
    expect(st().chart).toBeUndefined();
    applyPlotType("radar");
    applyPlotType("polar");
    expect(st().polarMode).toBe(true);
    expect(st().chart).toBeUndefined();
  });
  it("the toolbar's Cartesian button and the polar toggle drop the chart with the mode", () => {
    st().setPolarMode(false);
    expect(st().chart).toBeUndefined();
  });
  it("a sheet with fewer than 3 rows has no Radar tile", async () => {
    const { plotTypeUnavailable } = await import("../../../lib/plotTypes");
    expect(plotTypeUnavailable("radar", mk(2))).toMatch(/at least three rows/);
    expect(plotTypeUnavailable("radar", mk(3))).toBeNull();
  });
});
