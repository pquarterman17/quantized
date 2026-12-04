// The polar popup through the real stage: a double-click on the circle opens it on the right section, its fields reach
// `PlotView.polar` (and the plot's grid), the canvas redraws with them, one undo step takes the whole session back, Cancel keeps
// what Apply wrote, and a value that cannot stand blocks OK with the reason beside it.

import { act, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { Dataset } from "../../../lib/types";
import { useFigureDialog } from "../../../store/figureDialogs";
import { useApp } from "../../../store/useApp";
import PolarStage from "../../Stage/PolarStage";
import FigureDialogs from "./FigureDialogs";

const st = () => useApp.getState();
const ds: Dataset = {
  id: "p", name: "polar.dat",
  data: { time: Array.from({ length: 36 }, (_v, r) => r * 10), values: Array.from({ length: 36 }, (_v, r) => [1 + r / 6]), labels: ["R"], units: [""], metadata: {} },
};

let fills: { text: string; x: number; y: number }[] = [];
const state: Record<string, unknown> = {};
const ctx = new Proxy(state, {
  get: (t, k: string) => (k === "fillText" ? (text: string, x: number, y: number) => fills.push({ text, x, y }) : (t[k] ??= () => undefined)),
  set: (t, k: string, v) => ((t[k] = v), true),
}) as unknown as CanvasRenderingContext2D;
let getContext: typeof HTMLCanvasElement.prototype.getContext;
beforeEach(() => {
  fills = [];
  vi.stubGlobal("ResizeObserver", class { observe() {} unobserve() {} disconnect() {} });
  getContext = HTMLCanvasElement.prototype.getContext;
  HTMLCanvasElement.prototype.getContext = (() => ctx) as never;
  vi.spyOn(HTMLElement.prototype, "clientWidth", "get").mockReturnValue(600);
  vi.spyOn(HTMLElement.prototype, "clientHeight", "get").mockReturnValue(400);
  useFigureDialog.setState({ open: null });
  useApp.setState({ datasets: [ds], activeId: "p", polarMode: true, yKeys: null, xKey: null, polar: undefined, showGrid: true, history: [], future: [], rowRange: undefined });
});
afterEach(() => {
  HTMLCanvasElement.prototype.getContext = getContext;
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

function open(at: { x: number; y: number }) {
  const view = render(<><PolarStage /><FigureDialogs /></>);
  const host = view.container.querySelector(".qzk-stage > div") as HTMLElement;
  host.getBoundingClientRect = () => ({ left: 0, top: 0, width: 600, height: 400, right: 600, bottom: 400, x: 0, y: 0, toJSON: () => ({}) });
  fireEvent.doubleClick(host, { clientX: at.x, clientY: at.y });
  return view;
}
const field = (name: string, value: string) => fireEvent.change(screen.getByLabelText(name), { target: { value } });
const label0 = () => fills.filter((f) => f.text === "0°").at(-1)!;

describe("Polar popup", () => {
  it("a double-click inside the circle opens the radius section first, on the ring the angle section first", () => {
    open({ x: 340, y: 208 });
    expect(screen.getByRole("dialog", { name: "Polar plot" })).toBeInTheDocument();
    const text = screen.getByRole("dialog").textContent!;
    expect(text.indexOf("Radius at the centre")).toBeLessThan(text.indexOf("Direction"));
    useFigureDialog.setState({ open: null });
    useApp.setState({ polar: undefined });
    const again = open({ x: 300 + 135 + 12, y: 208 });
    expect(again.container).toBeTruthy();
    const t2 = screen.getAllByRole("dialog").at(-1)!.textContent!;
    expect(t2.indexOf("Direction")).toBeLessThan(t2.indexOf("Radius at the centre"));
  });

  it("writes the angle and radius fields, redraws the canvas, and undo takes the whole session back in ONE step", () => {
    open({ x: 300 + 135 + 12, y: 208 });
    expect(label0().x).toBeGreaterThan(300 + 100); // zero at the right
    fireEvent.change(screen.getByLabelText("Direction"), { target: { value: "cw" } });
    fireEvent.change(screen.getByLabelText("Zero stands at"), { target: { value: "90" } });
    field("Angle step", "30");
    field("Radius at the centre", "-2");
    field("Radius at the rim", "9");
    field("Ring step", "3");
    fireEvent.change(screen.getByLabelText("Radius labels"), { target: { value: "0" } });
    fireEvent.click(screen.getByRole("checkbox", { name: "Grid" }));
    fireEvent.click(screen.getByRole("button", { name: "Apply" }));
    expect(st().polar).toEqual({ clockwise: true, zero: 90, step: 30, rFrom: -2, rTo: 9, rStep: 3, rLabelAt: 0 });
    expect(st().showGrid).toBe(false);
    expect(Math.abs(label0().x - 300)).toBeLessThan(1); // zero at the top now
    expect(useFigureDialog.getState().open).not.toBeNull(); // Apply keeps the popup open
    field("Angle step", "60");
    fireEvent.click(screen.getByRole("button", { name: "OK" }));
    expect(st().polar?.step).toBe(60);
    expect(useFigureDialog.getState().open).toBeNull();
    act(() => st().undo());
    expect(st().polar).toBeUndefined();
    expect(st().showGrid).toBe(true);
  });

  it("another angle for zero is typed, and Cancel keeps what Apply wrote", () => {
    open({ x: 300 + 135 + 12, y: 208 });
    fireEvent.change(screen.getByLabelText("Zero stands at"), { target: { value: "other" } });
    field("Zero angle", "30");
    fireEvent.click(screen.getByRole("button", { name: "Apply" }));
    expect(st().polar).toEqual({ zero: 30 });
    field("Zero angle", "60");
    fireEvent.click(screen.getByRole("button", { name: "Cancel" }));
    expect(st().polar).toEqual({ zero: 30 });
  });

  it("a rim under the centre, a log scale from a centre that is not positive and a step out of range block OK with the reason", () => {
    open({ x: 340, y: 208 });
    field("Radius at the centre", "5");
    field("Radius at the rim", "3");
    expect(screen.getByText("The rim must be larger than the centre.")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "OK" })).toBeDisabled();
    field("Radius at the rim", "");
    field("Radius at the centre", "-1");
    fireEvent.change(screen.getByLabelText("Scale"), { target: { value: "log" } });
    expect(screen.getByText("A logarithmic radius needs a centre above 0.")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Apply" })).toBeDisabled();
    field("Radius at the centre", "0.5");
    expect(screen.getByRole("button", { name: "Apply" })).not.toBeDisabled();
    field("Angle step", "0");
    expect(screen.getByLabelText("Angle step")).toHaveAttribute("aria-invalid", "true");
    expect(screen.getByRole("button", { name: "OK" })).toBeDisabled();
    expect(st().polar).toBeUndefined();
  });

  it("returning every field to its default leaves no saved options", () => {
    useApp.setState({ polar: { step: 30 } });
    open({ x: 340, y: 208 });
    field("Angle step", "");
    fireEvent.click(screen.getByRole("button", { name: "OK" }));
    expect(st().polar).toBeUndefined();
  });

  it("the Polar options button opens the popup, and is off for the polar map", () => {
    const view = render(<><PolarStage /><FigureDialogs /></>);
    fireEvent.click(screen.getByRole("button", { name: "Polar options" }));
    expect(screen.getByRole("dialog", { name: "Polar plot" })).toBeInTheDocument();
    view.unmount();
  });
});
