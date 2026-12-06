// The figure face loads beside the first paint (the app never waits for it). When the files arrive, every OPEN plot is
// built or painted once more with the real metrics: a font-ready bump makes a PlotViewport create a new uPlot instance
// and a StatStageCanvas repaint, each exactly once, and a later `loadingdone` changes nothing.
import { act, render } from "@testing-library/react";
import { createRef } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type uPlot from "uplot";

import type { PlotViewportProps } from "./PlotViewport";

const { created, drawn, MockUPlot } = vi.hoisted(() => {
  const created: unknown[] = [];
  const drawn: unknown[] = [];
  class MockUPlot {
    scales = { x: { min: 0, max: 1 }, y: { min: 0, max: 1 } };
    series: unknown[];
    bands: unknown[];
    constructor(opts: { series: unknown[]; bands?: unknown[] }) {
      created.push(opts);
      this.series = opts.series;
      this.bands = opts.bands ?? [];
    }
    destroy(): void {}
    setSize(): void {}
    setScale(): void {}
    setSeries(): void {}
    setBand(): void {}
    redraw(): void {}
    batch(fn: (u: unknown) => void): void { fn(this); }
  }
  return { created, drawn, MockUPlot };
});
vi.mock("uplot", () => ({ default: MockUPlot }));
vi.mock("./statRender", async (importOriginal) => ({ ...(await importOriginal<typeof import("./statRender")>()), draw: () => void drawn.push(1) }));

class MockResizeObserver {
  observe(): void {}
  disconnect(): void {}
}

// A stand-in `document.fonts`: the face is "in" once `arrive()` runs, which fires `loadingdone` as a browser does.
const listeners = new Set<() => void>();
let loaded = false;
const fonts = {
  load: () => Promise.resolve([]),
  check: () => loaded,
  addEventListener: (_: string, fn: () => void) => void listeners.add(fn),
  removeEventListener: (_: string, fn: () => void) => void listeners.delete(fn),
};
const arrive = (): void => act(() => { loaded = true; listeners.forEach((fn) => fn()); });

beforeEach(() => {
  vi.resetModules();
  vi.stubGlobal("ResizeObserver", MockResizeObserver);
  listeners.clear();
  loaded = false;
  Object.defineProperty(document, "fonts", { value: fonts, configurable: true });
});
afterEach(() => {
  created.length = 0;
  drawn.length = 0;
  vi.unstubAllGlobals();
  Reflect.deleteProperty(document, "fonts");
});

describe("the figure font arriving after the first paint", () => {
  it("makes an open PlotViewport build one new uPlot instance, once", async () => {
    const { default: PlotViewport } = await import("./PlotViewport");
    const props = {
      displayPayload: { data: [[0, 1, 2], [10, 20, 30]], series: [{ label: "M", unit: "emu" }], xLabel: "Field", xUnit: "Oe" },
      plotRef: createRef<uPlot | null>(), theme: "light", accent: "blue", peakWizardEdit: null, anchorEdit: null,
      width: 600, height: 400, yScale: "linear", xScale: "linear", tool: "zoom", onReadout: vi.fn(),
    } as unknown as PlotViewportProps;
    render(<PlotViewport {...props} />);
    expect(created).toHaveLength(1); // painted at once, before the font is in
    arrive();
    expect(created).toHaveLength(2); // rebuilt with the real metrics
    arrive();
    expect(created).toHaveLength(2); // a second `loadingdone` (another face) is no new epoch: no third build
  });

  it("makes an open StatStageCanvas repaint once", async () => {
    const { default: StatStageCanvas } = await import("./StatStageCanvas");
    render(<StatStageCanvas data={null} theme="light" accent="violet" />);
    const before = drawn.length;
    expect(before).toBeGreaterThan(0); // painted at once
    arrive();
    expect(drawn.length).toBe(before + 1);
    arrive();
    expect(drawn.length).toBe(before + 1);
  });
});
