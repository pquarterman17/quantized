// The radar and Smith charts draw their legend into the canvas, as a part of the fitted layout: the plot's legend switch takes it away,
// and the chart takes the room. The export sends no text for it (`radarFigureSpec`, `smithFigureSpec`: their own tests).

import { act, cleanup, render } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { Dataset } from "../../lib/types";
import { useApp } from "../../store/useApp";
import PolarStage from "./PolarStage";

const ds: Dataset = {
  id: "c", name: "chart.dat",
  data: { time: [1, 2, 3, 4], values: [[0.2, 0.1], [0.3, 0.2], [0.1, 0.4], [0.2, 0.3]], labels: ["re", "im"], units: ["", ""], metadata: {} },
};
let fills: string[] = [];
const state: Record<string, unknown> = {};
const ctx = new Proxy(state, {
  get: (t, k: string) => (k === "fillText" ? (text: string) => fills.push(text) : k === "measureText" ? (s: string) => ({ width: s.length * 6 }) : (t[k] ??= () => undefined)),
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
});
afterEach(() => {
  cleanup();
  HTMLCanvasElement.prototype.getContext = getContext;
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe.each([
  ["radar", { kind: "radar" }, "A"],
  ["smith", { kind: "smith" }, "im"],
] as const)("%s chart legend", (_name, chart, text) => {
  it("is drawn while the legend switch is on and gone when it is off", () => {
    useApp.setState({ datasets: [ds], activeId: "c", polarMode: true, chart, yKeys: null, xKey: null, seriesStyles: {}, seriesLabels: {}, showGrid: true, rowRange: undefined, showLegend: true, polar: undefined } as never);
    render(<PolarStage />);
    const on = fills.filter((f) => f.includes(text) || f.includes("re")).length;
    expect(on).toBeGreaterThan(0);
    fills = [];
    act(() => useApp.getState().setShowLegend(false));
    const off = fills.filter((f) => f.includes(text) || f.includes("re")).length;
    expect(off).toBeLessThan(on);
  });
});
