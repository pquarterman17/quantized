// A framed multi-panel page whose gap between two frames cannot hold the axis bands that must fit in it is redrawn
// at one smaller scale (`lib/panelBandScale.ts`): fonts and bands shrink together, never past the floor, and a page
// with roomy gaps is built once and not touched. Real resolver, real `MultiPanelStage`, the shared SOP_meas Graph4
// frames (`tests/fixtures/wire/strip_layout.json`); uPlot is a mock that reports the bands the options ask for.
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

import { cleanup, render, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { spatialComposition } from "../../lib/composition";
import type { SpatialPanel } from "../../lib/multipanel";
import { resolveSpatialPanels } from "../../lib/originSpatialPanels";
import type { Dataset, OriginFigure } from "../../lib/types";
import { useApp } from "../../store/useApp";
import MultiPanelStage from "./MultiPanelStage";

const { plots, created, MockUPlot } = await vi.hoisted(async () => {
  const { livePlots } = await import("../../test/plotRecorder");
  // uPlot's axis bands (CSS px): left tick labels + title, top padding, right padding, bottom tick labels + title.
  const BANDS = { l: 62, t: 9, r: 11, b: 48 };
  const plots = livePlots<MockUPlot>();
  const created = plots.live;
  class MockUPlot {
    static pxRatio = 1;
    scales = { x: { min: 0, max: 1 } };
    width: number;
    height: number;
    bbox = { left: 0, top: 0, width: 0, height: 0 };
    constructor(public opts: { width: number; height: number }, public data: unknown[][]) {
      this.width = opts.width;
      this.height = opts.height;
      this.measure();
      plots.add(this, this);
    }
    measure(): void {
      this.bbox = { left: BANDS.l, top: BANDS.t, width: this.width - BANDS.l - BANDS.r, height: this.height - BANDS.t - BANDS.b };
    }
    destroy(): void {
      plots.drop(this);
    }
    setSize(s: { width: number; height: number }): void {
      this.width = s.width;
      this.height = s.height;
      this.measure();
    }
    setScale(): void {}
  }
  return { plots, created, MockUPlot };
});
vi.mock("uplot", () => ({ default: MockUPlot }));

const here = dirname(fileURLToPath(import.meta.url));
const FX = JSON.parse(readFileSync(join(here, "../../../../tests/fixtures/wire/strip_layout.json"), "utf-8")) as {
  frames: { left: number; top: number; right: number; bottom: number }[];
};
const meta = { origin_book: "Book1", origin_column_names: ["B", "C"], x_column_name: "A" };
const ds: Dataset = {
  id: "d1", name: "Book1",
  data: { time: [1, 2, 3], values: [[5, -25], [6, 15], [7, 35]], labels: ["B", "C"], units: ["", ""], metadata: meta },
};
const fig = (layer: number, over: Partial<OriginFigure>): OriginFigure =>
  ({ name: "Graph4", layer, x_from: 0, x_to: 10, x_log: false, y_from: 0, y_to: 10, y_log: false, n_curves: 1, annotations: [], frame: FX.frames[layer - 1], ...over }) as OriginFigure;
const BINS = { begin: -30, end: 80, width: 20, closed: "left", lastBin: "full", norm: "count" } as const;
const family = [
  { id: "f1", stem: "s", datasetId: "d1", siblingIds: ["d1"], figure: fig(1, { curves: [{ book: "Book1", x: "A", y: "B", style: "scatter" }] }) },
  { id: "f2", stem: "s", datasetId: "d1", siblingIds: ["d1"], figure: fig(2, { x_from: -30, x_to: 90, y_from: 0, y_to: 3, curves: [{ book: "Book1", x: "", y: "C", plotType: "histogram" as const, histBins: BINS }] }) },
];

beforeEach(() => {
  created.length = 0;
  plots.all.length = 0;
  vi.stubGlobal("ResizeObserver", class { observe() {} unobserve() {} disconnect() {} });
  useApp.setState(useApp.getInitialState(), true);
});
afterEach(() => {
  cleanup(); // unmount before the ResizeObserver stub goes: a lazy child can mount in between on a slow runner
  vi.unstubAllGlobals();
});


const fontPx = (u: { opts: unknown }, i: number) => Number.parseFloat(String((u.opts as unknown as { axes: { font: string }[] }).axes[i].font));
const titlePx = (u: { opts: unknown }, i: number) => /([\d.]+)px/.exec(String((u.opts as unknown as { axes: { labelFont: string }[] }).axes[i].labelFont))![1];

function mount(hostHeight: number, fam = family) {
  Object.defineProperty(HTMLElement.prototype, "clientWidth", { configurable: true, get: () => 600 });
  Object.defineProperty(HTMLElement.prototype, "clientHeight", { configurable: true, get: () => hostHeight });
  const panels: SpatialPanel[] = resolveSpatialPanels(fam, [ds])!.panels;
  const comp = spatialComposition(panels);
  useApp.setState({ datasets: [ds], activeId: "d1", composition: comp });
  return render(<MultiPanelStage composition={comp} />);
}
afterEach(() => {
  delete (HTMLElement.prototype as unknown as Record<string, unknown>).clientWidth;
  delete (HTMLElement.prototype as unknown as Record<string, unknown>).clientHeight;
});

describe("a gap that cannot hold its axis bands", () => {
  it("rebuilds every panel at a smaller scale: fonts down, never under the floor", async () => {
    mount(200); // the frames' gap is ~23 px; the bottom band asks 48
    await waitFor(() => expect(plots.all.length).toBeGreaterThanOrEqual(4)); // the default build, then the scaled one
    const [d0, d1, s0, s1] = plots.all.slice(-4);
    expect(fontPx(d0, 0)).toBeGreaterThanOrEqual(12);
    for (const u of [s0, s1]) {
      expect(fontPx(u, 0)).toBeLessThan(fontPx(d0, 0));
      expect(fontPx(u, 0)).toBeGreaterThanOrEqual(0.65 * fontPx(d0, 0) - 0.1); // the readable floor
      expect(fontPx(u, 1)).toBeCloseTo(fontPx(u, 0), 5);
    }
    expect(Number(titlePx(s0, 0))).toBeLessThan(Number(titlePx(d0, 0)));
    expect(d1.opts).toBeTruthy();
  });

  it("builds a roomy page once, at the default fonts", async () => {
    mount(800); // a 4x taller host: the gap is ~110 px, more than the 48 px band
    await waitFor(() => expect(created.length).toBe(2));
    await new Promise((r) => setTimeout(r, 30));
    expect(created.length).toBe(2);
    expect(fontPx(created[0], 0)).toBeGreaterThanOrEqual(12);
    // no second, scaled pass: every build there ever was is at the same fonts
    expect(new Set(plots.all.map((u) => fontPx(u, 0))).size).toBe(1);
  });

  it("asks no room for the x axis a shared-x stack blanks, so such a page is not shrunk for it", async () => {
    // Both layers share one x range: the upper panel's x tick values and title are blanked (Origin's shared axis).
    const shared = family.map((e) => ({ ...e, figure: { ...e.figure, x_from: 0, x_to: 10 } }));
    mount(200, shared);
    await waitFor(() => expect(created.length).toBe(2));
    await new Promise((r) => setTimeout(r, 30));
    expect(created.length).toBe(2); // built once: nothing to fit in the gap
    expect(fontPx(created[0], 0)).toBeGreaterThanOrEqual(12);
  });
});
