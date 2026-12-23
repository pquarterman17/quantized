// A page's free text takes the page's band scale (`lib/panelTextScale.ts`): when the gaps cannot hold the bands the stage rebuilds every
// panel at one smaller scale, and the panel's notes and the page labels shrink by that same scale (SOP_meas Graph54, 760 x 600: the notes
// "Voltage limited" and "Current Limited" ran past their panel and the letters d, e, f stood on the strip titles of the row above).
// Real resolver, real `MultiPanelStage`; uPlot is a mock that reports the bands the options ask for.
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

import { cleanup, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { spatialComposition } from "../../lib/composition";
import { resolveSpatialPanels } from "../../lib/originSpatialPanels";
import type { Annotation, Dataset, OriginFigure } from "../../lib/types";
import { useApp } from "../../store/useApp";
import { bandScaleOf } from "../../lib/annotationGeometry";
import { scaledNotes } from "../../lib/panelTextScale";
import MultiPanelStage from "./MultiPanelStage";

const { plots, created, MockUPlot } = await vi.hoisted(async () => {
  const { livePlots } = await import("../../test/plotRecorder");
  const BANDS = { l: 62, t: 9, r: 11, b: 48 };
  const plots = livePlots<MockUPlot>();
  const created = plots.live;
  class MockUPlot {
    static pxRatio = 1;
    scales = { x: { min: 0, max: 1 } };
    width: number;
    height: number;
    bbox = { left: 0, top: 0, width: 0, height: 0 };
    constructor(public opts: { width: number; height: number; annotations?: Annotation[] }, public data: unknown[][]) {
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
vi.mock("../../lib/panelTextScale", async (orig) => {
  const actual = await orig<typeof import("../../lib/panelTextScale")>();
  return { ...actual, scaledNotes: vi.fn(actual.scaledNotes) };
});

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
  { id: "f1", stem: "s", datasetId: "d1", siblingIds: ["d1"], figure: fig(1, { curves: [{ book: "Book1", x: "A", y: "B", style: "scatter" }], page_notes: [{ text: "d", u: -0.16, v: -0.1 }] }) },
  { id: "f2", stem: "s", datasetId: "d1", siblingIds: ["d1"], figure: fig(2, { x_from: -30, x_to: 90, y_from: 0, y_to: 3, curves: [{ book: "Book1", x: "", y: "C", plotType: "histogram" as const, histBins: BINS }] }) },
];
const NOTES: Annotation[] = [{ id: "n1", x: 1, y: 1, text: "Voltage\nlimited" }, { id: "n2", x: 5, y: 5, text: "Current\nLimited", size: 20 }];

beforeEach(() => {
  created.length = 0;
  plots.all.length = 0;
  vi.mocked(scaledNotes).mockClear();
  vi.stubGlobal("ResizeObserver", class { observe() {} unobserve() {} disconnect() {} });
  useApp.setState(useApp.getInitialState(), true);
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  delete (HTMLElement.prototype as unknown as Record<string, unknown>).clientWidth;
  delete (HTMLElement.prototype as unknown as Record<string, unknown>).clientHeight;
});

async function mount(hostHeight: number, builds: number) {
  Object.defineProperty(HTMLElement.prototype, "clientWidth", { configurable: true, get: () => 600 });
  Object.defineProperty(HTMLElement.prototype, "clientHeight", { configurable: true, get: () => hostHeight });
  const panels = resolveSpatialPanels(family, [ds])!.panels;
  panels[0] = { ...panels[0], annotations: NOTES };
  const comp = spatialComposition(panels);
  useApp.setState({ datasets: [ds], activeId: "d1", originFigures: family as never, composition: comp });
  render(<MultiPanelStage composition={comp} />);
  await waitFor(() => expect(plots.all.length).toBeGreaterThanOrEqual(builds)); // 2 panels, or 2 and then 2 scaled ones
  const label = await screen.findByLabelText("Page label d");
  return { label, last: lastNotes() };
}
// the notes the panel that has them was last built with
const lastNotes = () => vi.mocked(scaledNotes).mock.results.map((r) => r.value as readonly Annotation[] | undefined).filter((v) => v?.length).pop();
const noteSizes = (notes: readonly Annotation[] | undefined) => (notes ?? []).map((a) => a.size);
const px = (s: string) => Number.parseFloat(s);

describe("a page's free text under the band scale", () => {
  it("a roomy page keeps its notes and its letters at full size", async () => {
    const { label, last } = await mount(800, 2);
    expect(noteSizes(last)).toEqual([undefined, 20]);
    expect(bandScaleOf(last![0])).toBeUndefined();
    expect(px(label.style.fontSize)).toBeGreaterThanOrEqual(12);
  });

  it("a page that shrinks its bands shrinks its notes and letters by the same scale", async () => {
    const roomy = await mount(800, 2);
    const full = px(roomy.label.style.fontSize);
    cleanup();
    created.length = 0;
    const { label, last } = await mount(200, 4);
    const s = px(label.style.fontSize) / full;
    expect(s).toBeLessThan(1);
    expect(s).toBeGreaterThanOrEqual(0.65 - 1e-9); // the band floor
    const [plain, sized] = last ?? [];
    expect(sized?.size).toBeCloseTo(20 * s, 6); // its own size times the scale
    expect(plain?.size).toBeUndefined(); // an unsized note never gets one (an imported note with a size is not kept in its frame)
    expect(bandScaleOf(plain!)).toBeCloseTo(s, 6); // it draws at its base size times the same scale as the labels and the ticks
  });
});
