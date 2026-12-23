// browser-look37 W1: on SOP_meas Graph4 a histogram strip's decoded frame is 236 page units tall under a scatter frame
// of 898, and a frame is Origin's PLOT area (the axes sit outside it). The stage drew the frame as the OUTER box, so
// the axis bands ate the strip (about 8 px). The decoded figure family goes through the real resolver and the real
// `MultiPanelStage`; each panel's PLOT area (its box minus uPlot's own axis bands) must be its frame, whatever the
// bands are. The fixture is `tests/fixtures/wire/strip_layout.json` (its Python half renders the same rects).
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

const { created, MockUPlot, BANDS } = await vi.hoisted(async () => {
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
  return { created, MockUPlot, BANDS };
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

const px = (s: string) => Number.parseFloat(s);
beforeEach(() => {
  created.length = 0;
  vi.stubGlobal("ResizeObserver", class { observe() {} unobserve() {} disconnect() {} });
  useApp.setState(useApp.getInitialState(), true);
});
afterEach(() => {
  cleanup(); // unmount before the ResizeObserver stub goes: a lazy child can mount in between on a slow runner
  vi.unstubAllGlobals();
});

describe("a frame is the plot area of its panel", () => {
  it("gives the strip its frame's share of the scatter's height, whatever the axis bands", async () => {
    const resolved = resolveSpatialPanels(family, [ds])!;
    expect(resolved.layout).toBe("tiled"); // no decoded page: the Graph4 situation
    const panels: SpatialPanel[] = resolved.panels;
    expect(panels[0].frameRect && panels[1].frameRect).toBeTruthy(); // the real resolver decoded both frames
    useApp.setState({ datasets: [ds], activeId: "d1", composition: spatialComposition(panels) });
    const { container } = render(<MultiPanelStage composition={spatialComposition(panels)} />);
    await waitFor(() => expect(created.length).toBe(2));
    const divs = [...container.querySelectorAll<HTMLElement>(".qzk-spatial-panel")];
    const plot = divs.map((d) => ({
      left: px(d.style.left) + BANDS.l, top: px(d.style.top) + BANDS.t,
      width: px(d.style.width) - BANDS.l - BANDS.r, height: px(d.style.height) - BANDS.t - BANDS.b,
    }));
    const [fa, fb] = FX.frames;
    const want = (fb.bottom - fb.top) / (fa.bottom - fa.top); // 236 / 898
    expect(plot[1].height / plot[0].height).toBeCloseTo(want, 1); // whole-pixel rounding only
    expect(plot[1].width / plot[0].width).toBeCloseTo(1, 1); // the same column width
    expect(plot[0].left).toBeCloseTo(plot[1].left, 0);
    // the stack of frames, vertical gap included, keeps its decoded proportions
    const gap = plot[1].top - (plot[0].top + plot[0].height);
    expect(gap / plot[0].height).toBeCloseTo((fb.top - fa.bottom) / (fa.bottom - fa.top), 1);
    // and the axis bands fit inside the host (nothing is pushed off the stage's edge)
    for (const d of divs) {
      expect(px(d.style.left)).toBeGreaterThanOrEqual(0);
      expect(px(d.style.top)).toBeGreaterThanOrEqual(0);
      expect(px(d.style.left) + px(d.style.width)).toBeLessThanOrEqual(600 + 1);
      expect(px(d.style.top) + px(d.style.height)).toBeLessThanOrEqual(400 + 1);
    }
    // uPlot is told the outer size it was placed at
    expect([created[0].width, created[0].height]).toEqual([px(divs[0].style.width), px(divs[0].style.height)]);
  });

  it("keeps an inset's opaque face to its own plot area, so the parent's axis line stays visible", async () => {
    // fig_CCCVerror layers 1 and 7: a histogram inset inside its scatter's frame, near the scatter's bottom edge.
    const frames = [
      { left: 1655, top: 792, right: 6044, bottom: 4325 },
      { left: 3994, top: 2807, right: 5460, bottom: 3922 },
    ];
    const withFrames = family.map((e, i) => ({ ...e, figure: { ...e.figure, frame: frames[i] } }));
    const resolved = resolveSpatialPanels(withFrames, [ds])!;
    expect(resolved.panels[1].inset).toEqual({ parent: 0 });
    const comp = spatialComposition(resolved.panels);
    useApp.setState({ datasets: [ds], activeId: "d1", composition: comp });
    const { container } = render(<MultiPanelStage composition={comp} />);
    await waitFor(() => expect(created.length).toBe(2));
    const inset = container.querySelectorAll<HTMLElement>(".qzk-spatial-panel")[1];
    expect(inset.style.zIndex).toBe("2");
    // the face is one box of the plot area's size at the bands' offset, not the whole outer box
    const w = px(inset.style.width) - BANDS.l - BANDS.r;
    const h = px(inset.style.height) - BANDS.t - BANDS.b;
    expect(inset.style.background).toContain(`${BANDS.l}px ${BANDS.t}px / ${w}px ${h}px no-repeat`);
  });
});
