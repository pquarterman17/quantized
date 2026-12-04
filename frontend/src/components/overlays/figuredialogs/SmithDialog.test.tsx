// The Smith chart through the real stage and popups: the picker's tile switches to it (one undo step), the canvas writes the
// caption that says what the columns were read as (so a wrong choice shows), the cursor reads Z, Gamma and SWR of the nearest point's
// true row, a double-click off the trace opens the options and on a point the trace's popup, a point outside the unit circle is
// counted and not drawn, and a saved figure of one is a Smith request, not an XY plot.

import { act, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { applyPlotType } from "../../../lib/figureDialogActions";
import { smithPixel } from "../../Stage/smithDraw";
import type { Dataset } from "../../../lib/types";
import { useFigureDialog } from "../../../store/figureDialogs";
import { useApp } from "../../../store/useApp";
import PolarStage from "../../Stage/PolarStage";
import FigureDialogs from "./FigureDialogs";

const st = () => useApp.getState();
const ds: Dataset = {
  id: "s", name: "s11.dat",
  data: { time: [1e9, 2e9, 3e9, 4e9], values: [[50, 0], [100, 0], [50, 50], [-20, 0]], labels: ["R", "X"], units: ["ohm", "ohm"], metadata: { x_column_name: "f" } },
};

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
  useApp.setState({ datasets: [ds], activeId: "s", polarMode: true, chart: { kind: "smith" }, polar: undefined, yKeys: null, xKey: null, seriesStyles: {}, seriesLabels: {}, showGrid: true, history: [], future: [], rowRange: undefined, plotTitle: "" });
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
/** The pixel of a Gamma on the stage (the painter's own layout is read back from the grid labels: the "1" stands at the centre). */
const centre = () => fills.find((f) => f.text === "1")!;

describe("Smith chart", () => {
  it("writes the caption, the grid labels and the count of the point outside the unit circle", () => {
    mount();
    const texts = fills.map((f) => f.text);
    expect(texts).toContain("z = (R + j X) / Z0, Z0 = 50 \u03a9  \u00b7  \u0393 = (z \u2212 1) / (z + 1)  \u00b7  impedance grid");
    expect(texts).toContain("+j1");
    expect(texts.join("|")).toMatch(/1 point outside the unit circle \(R < 0, or \|\u0393\| > 1: an active device\), not drawn/);
  });

  it("the options popup: S11 as the input changes the caption, one undo step takes the session back", () => {
    const { host } = mount();
    fireEvent.doubleClick(host, { clientX: 20, clientY: 600 });
    expect(screen.getByRole("dialog", { name: "Smith chart" })).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText("The two columns hold"), { target: { value: "s11" } });
    fireEvent.change(screen.getByLabelText("Grid kind"), { target: { value: "y" } });
    fireEvent.click(screen.getByRole("button", { name: "Apply" }));
    expect(st().chart).toEqual({ kind: "smith", input: "s11", admittance: true });
    fireEvent.click(screen.getByRole("button", { name: "OK" }));
    act(() => st().undo());
    expect(st().chart).toEqual({ kind: "smith" });
  });

  it("the cursor on a point reads its Z, Gamma and SWR with the TRUE worksheet row", () => {
    const { host } = mount();
    // z = 1 + j (row 3) is Gamma 0.2 + 0.4j: find its pixel from the centre label ("1" stands at Gamma = 0) and the radius from "5" (Gamma 2/3)
    const c = centre(), five = fills.find((f) => f.text === "5")!;
    const R = (five.x - c.x) / (2 / 3);
    const [px, py] = smithPixel({ cx: c.x, cy: c.y - 3, R }, [0.2, 0.4]);
    fireEvent.mouseMove(host, { clientX: px, clientY: py });
    expect(fills.map((f) => f.text).join("|")).toMatch(/row 3: Z = 50 \+ j50 \u03a9 \(z = 1 \+ j1\), \u0393 = 0\.4472 \u2220 63\.43\u00b0, SWR = 2\.618/);
  });

  it("a double-click on a point opens the trace's popup without a fill", () => {
    const { host } = mount();
    const c = centre(), five = fills.find((f) => f.text === "5")!;
    const R = (five.x - c.x) / (2 / 3);
    const [px, py] = smithPixel({ cx: c.x, cy: c.y - 3, R }, [0.2, 0.4]);
    fireEvent.doubleClick(host, { clientX: px, clientY: py });
    expect(screen.getByRole("dialog", { name: "Smith chart trace" })).toBeInTheDocument();
    expect(screen.queryByLabelText(/Fill the polygon/)).toBeNull();
    fireEvent.change(screen.getByLabelText("Line width"), { target: { value: "3" } });
    fireEvent.click(screen.getByRole("button", { name: "OK" }));
    expect(Object.values(st().seriesStyles)[0]).toMatchObject({ width: 3 });
  });
});

describe("the plot type picker", () => {
  it("Smith chart turns it on in one undo step; a sheet with one column has no tile", async () => {
    useApp.setState({ polarMode: false, chart: undefined });
    applyPlotType("smith");
    expect(st().chart).toEqual({ kind: "smith" });
    expect(st().polarMode).toBe(true);
    act(() => st().undo());
    expect(st().chart).toBeUndefined();
    const { plotTypeUnavailable } = await import("../../../lib/plotTypes");
    const one = { ...ds, data: { ...ds.data, labels: ["R"], values: [[1]], units: [""], time: [1] } } as Dataset;
    expect(plotTypeUnavailable("smith", one)).toMatch(/two columns/);
    expect(plotTypeUnavailable("smith", ds)).toBeNull();
  });
});
