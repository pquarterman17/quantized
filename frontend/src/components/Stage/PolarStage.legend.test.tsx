// The polar plot's legend through the real stage: it stands where the plot says, a drag moves it (one undo step), a double-click opens its
// popup, the legend switch hides it, and the circle gives an outside legend the room it measures.

import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

import type { Dataset } from "../../lib/types";
import { useFigureDialog } from "../../store/figureDialogs";
import { preloadLegendDrag } from "../../lib/legendDrag";
import { useApp } from "../../store/useApp";
import FigureDialogs from "../overlays/figuredialogs/FigureDialogs";
import PolarStage from "./PolarStage";

const st = () => useApp.getState();
const ds: Dataset = {
  id: "p", name: "polar.dat",
  data: { time: [0, 90, 180, 270], values: [[1, 2], [2, 3], [3, 2], [2, 1]], labels: ["R", "S"], units: ["", ""], metadata: {} },
};
const ctx = new Proxy({} as Record<string, unknown>, { get: (t, k: string) => (t[k] ??= () => undefined), set: (t, k: string, v) => ((t[k] = v), true) }) as unknown as CanvasRenderingContext2D;
let getContext: typeof HTMLCanvasElement.prototype.getContext;

beforeEach(() => {
  vi.stubGlobal("ResizeObserver", class { observe() {} unobserve() {} disconnect() {} });
  getContext = HTMLCanvasElement.prototype.getContext;
  HTMLCanvasElement.prototype.getContext = (() => ctx) as never;
  vi.spyOn(HTMLElement.prototype, "clientWidth", "get").mockReturnValue(600);
  vi.spyOn(HTMLElement.prototype, "clientHeight", "get").mockReturnValue(400);
  useFigureDialog.setState({ open: null });
  useApp.setState({ datasets: [ds], activeId: "p", polarMode: true, yKeys: null, xKey: null, polar: undefined, showGrid: true, history: [], future: [], rowRange: undefined, seriesStyles: {}, seriesLabels: {}, showLegend: true, legendPos: "auto", legendXY: null, legendFrameXY: null, legendTitle: null, legendLook: undefined, plotTool: "pointer", hiddenChannels: [] });
});
afterEach(() => {
  cleanup();
  HTMLCanvasElement.prototype.getContext = getContext;
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

beforeAll(async () => {
  preloadLegendDrag(); // the box mover loads on demand; a mounted legend has asked for it long before a press
  await vi.dynamicImportSettled();
});

describe("polar legend on the stage", () => {
  it("lists every curve and goes with the legend switch", () => {
    const { container } = render(<PolarStage />);
    expect([...container.querySelectorAll(".qzk-legend-label")].map((e) => e.textContent)).toEqual(["R", "S"]);
    act(() => st().setShowLegend(false));
    expect(container.querySelector(".qzk-legend")).toBeNull();
  });

  it("a double-click on the box opens the Legend popup", () => {
    const { container } = render(<><PolarStage /><FigureDialogs /></>);
    fireEvent.doubleClick(container.querySelector(".qzk-legend") as HTMLElement);
    expect(screen.getByRole("dialog", { name: "Legend" })).toBeInTheDocument();
  });

  it("a drag moves the box as one undo step, and the position is the plot's legendXY", () => {
    const { container } = render(<PolarStage />);
    const box = container.querySelector(".qzk-legend") as HTMLElement;
    const stage = box.parentElement as HTMLElement;
    stage.getBoundingClientRect = () => ({ left: 0, top: 0, width: 600, height: 400, right: 600, bottom: 400, x: 0, y: 0, toJSON: () => ({}) });
    vi.stubGlobal("requestAnimationFrame", (f: () => void) => { f(); return 1; });
    fireEvent.mouseDown(box, { button: 0, clientX: 10, clientY: 10 });
    fireEvent.mouseMove(document, { clientX: 310, clientY: 210 });
    fireEvent.mouseUp(document);
    expect(st().legendXY).not.toBeNull();
    expect(st().legendXY).toHaveLength(4); // a hand placement against the circle's frame
    expect(box.style.left + box.style.right).toContain("--qz-frame-width");
    act(() => st().undo());
    expect(st().legendXY).toBeNull();
  });

  it("a click on a row hides nothing: the plot draws every curve", () => {
    const { container } = render(<PolarStage />);
    fireEvent.click(container.querySelector(".qzk-legend .it") as HTMLElement);
    expect(st().hiddenChannels).toEqual([]);
  });

  it("an outside legend takes room from the circle, and the circle's square is the legend's frame", () => {
    vi.spyOn(HTMLElement.prototype, "offsetWidth", "get").mockImplementation(function (this: HTMLElement) { return this.classList.contains("qzk-legend") ? 150 : 0; });
    const { container } = render(<PolarStage />);
    const stage = container.querySelector(".qzk-stage") as HTMLElement;
    const wide = Number(stage.style.getPropertyValue("--qz-frame-width").replace("px", ""));
    act(() => st().setLegendPos("ne")); // a corner: inside the frame, no room taken
    const free = Number(stage.style.getPropertyValue("--qz-frame-width").replace("px", ""));
    expect(wide).toBeGreaterThan(0);
    expect(wide).toBeLessThanOrEqual(free);
    expect(stage.style.getPropertyValue("--qz-frame-left")).toMatch(/px$/);
  });
});
