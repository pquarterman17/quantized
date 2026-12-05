// The polar angle's unit through the real popup and stage: "Angle column in" and "Label angles in" reach `PlotView.polar`, the
// canvas draws a radian column where the same angles in degrees stand and writes the spokes as fractions of pi, the caption names
// the unit, one undo step takes the session back, and a plot nobody touched is drawn as before.

import { act, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { Dataset } from "../../../lib/types";
import { useFigureDialog } from "../../../store/figureDialogs";
import { useApp } from "../../../store/useApp";
import PolarStage from "../../Stage/PolarStage";
import FigureDialogs from "./FigureDialogs";

const st = () => useApp.getState();
const DEG = Array.from({ length: 12 }, (_v, r) => r * 30);
const mk = (time: number[]): Dataset => ({ id: "p", name: "polar.dat", data: { time, values: time.map((_t, r) => [1 + r]), labels: ["R"], units: [""], metadata: {} } });

let fills: string[] = [];
let path: [number, number][] = [];
const state: Record<string, unknown> = {};
const ctx = new Proxy(state, {
  get: (t, k: string) =>
    k === "fillText" ? (text: string) => fills.push(text)
    : k === "moveTo" || k === "lineTo" ? (x: number, y: number) => path.push([x, y])
    : (t[k] ??= () => undefined),
  set: (t, k: string, v) => ((t[k] = v), true),
}) as unknown as CanvasRenderingContext2D;
let getContext: typeof HTMLCanvasElement.prototype.getContext;
beforeEach(() => {
  fills = [];
  path = [];
  vi.stubGlobal("ResizeObserver", class { observe() {} unobserve() {} disconnect() {} });
  getContext = HTMLCanvasElement.prototype.getContext;
  HTMLCanvasElement.prototype.getContext = (() => ctx) as never;
  vi.spyOn(HTMLElement.prototype, "clientWidth", "get").mockReturnValue(600);
  vi.spyOn(HTMLElement.prototype, "clientHeight", "get").mockReturnValue(400);
  useFigureDialog.setState({ open: null });
  useApp.setState({ datasets: [mk(DEG)], activeId: "p", polarMode: true, yKeys: null, xKey: null, polar: undefined, showGrid: false, history: [], future: [], rowRange: undefined });
});
afterEach(() => {
  HTMLCanvasElement.prototype.getContext = getContext;
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

const curve = (): [number, number][] => path.slice(-DEG.length); // showGrid is off: the last moveTo / lineTo calls are the curve
function mount() {
  const view = render(<><PolarStage /><FigureDialogs /></>);
  fireEvent.click(screen.getByRole("button", { name: "Polar options" }));
  return view;
}

describe("polar angle unit", () => {
  it("both selects write the options in one undo step and the canvas follows", () => {
    mount();
    fireEvent.change(screen.getByLabelText("Label angles in"), { target: { value: "rad" } });
    fireEvent.change(screen.getByLabelText("Angle step"), { target: { value: "30" } });
    fireEvent.click(screen.getByRole("button", { name: "OK" }));
    expect(st().polar).toEqual({ step: 30, labelUnit: "rad" });
    expect(fills).toContain("π/6");
    expect(fills).toContain("11π/6");
    expect(fills).toContain("angle (rad)  ·  radius = value");
    expect(fills).not.toContain("30°");
    act(() => st().undo());
    expect(st().polar).toBeUndefined();
  });

  it("a radian column is drawn where the same angles in degrees are, and back to degrees leaves no option", () => {
    const { unmount } = render(<PolarStage />);
    const inDegrees = curve();
    unmount();
    path = [];
    useApp.setState({ datasets: [mk(DEG.map((d) => (d * Math.PI) / 180))], polar: undefined });
    render(<PolarStage />);
    const misread = curve(); // read as degrees: the curve is a sliver, not the spiral
    expect(Math.abs(misread[11][1] - misread[0][1])).toBeLessThan(Math.abs(inDegrees[11][1] - inDegrees[0][1]) * 0.99 + 200);
    expect(misread[3][0]).not.toBeCloseTo(inDegrees[3][0], 0);
    useApp.setState({ polar: { unit: "rad" } });
    path = [];
    render(<PolarStage />);
    curve().forEach(([x, y], k) => expect([x, y]).toEqual([expect.closeTo(inDegrees[k][0], 6), expect.closeTo(inDegrees[k][1], 6)]));
    expect(fills).toContain("45°"); // the labels stay in degrees
  });

  it("the popup's Angle column select sets the unit, and choosing degrees again takes it out", () => {
    mount();
    fireEvent.change(screen.getByLabelText("Angle column in"), { target: { value: "rad" } });
    fireEvent.click(screen.getByRole("button", { name: "Apply" }));
    expect(st().polar).toEqual({ unit: "rad" });
    fireEvent.change(screen.getByLabelText("Angle column in"), { target: { value: "deg" } });
    fireEvent.click(screen.getByRole("button", { name: "OK" }));
    expect(st().polar).toBeUndefined();
  });

  it("a plot nobody touched writes degrees and the old caption", () => {
    render(<PolarStage />);
    expect(fills).toContain("45°");
    expect(fills).toContain("angle (°)  ·  radius = value");
  });
});

describe("polar angle unit hint", () => {
  it("a column whose unit says rad gets a note in the popup and no silent change to the plot", () => {
    const d = mk(DEG);
    d.data.metadata = { x_column_unit: "rad" };
    useApp.setState({ datasets: [d] });
    mount();
    expect(screen.getByText(/unit is rad: choose Radians/)).toBeInTheDocument();
    expect(st().polar).toBeUndefined();
  });
});
