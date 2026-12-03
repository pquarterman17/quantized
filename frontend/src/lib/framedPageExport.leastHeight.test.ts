// "Export figure" and "Export page" keep a least height for the plots (F-374): falcon `fig_data` (one column, two
// panels three times as wide as high) came out 1 in high per panel, so the y titles ran into each other.
import { describe, expect, it } from "vitest";

import { FRAMED_BANDS_IN, FRAMED_MAX_IN, framedPage, LEAST_PLOT_IN, readablePage } from "./framedPageExport";
import type { SpatialPanel } from "./multipanel";

const panel = (over: Partial<SpatialPanel>): SpatialPanel => ({
  datasetId: "d", xKey: null, yKeys: [0], xLim: [0, 1], yLim: [0, 1], xLog: false, yLog: false, row: 0, col: 0, ...over,
});
// falcon fig_data, as the decode gives it (two stacked wide panels)
const ASPECT = 1.4312188168210978;
const falcon = [
  panel({ row: 0, col: 0, frameRect: { left: 0, top: 0, width: 1, height: 0.4716 }, layoutAspect: ASPECT, pageAspect: 1.431,
    pageRect: { left: 0.08, top: 0.02, width: 0.88, height: 0.4149 } }),
  panel({ row: 1, col: 0, frameRect: { left: 0, top: 0.5284, width: 1, height: 0.4716 }, layoutAspect: ASPECT, pageAspect: 1.431,
    pageRect: { left: 0.08, top: 0.485, width: 0.88, height: 0.4149 } }),
];
const plotIn = (pg: { panels: SpatialPanel[]; pageSetup: { height: number } }) =>
  Math.min(...pg.panels.map((p) => p.pageRect!.height * pg.pageSetup.height));

describe("Export figure, size left blank", () => {
  it("grows the figure, its aspect kept, until the lowest plot is the least height", () => {
    const pg = framedPage(falcon, null, null)!;
    expect(plotIn(pg)).toBeCloseTo(LEAST_PLOT_IN, 6);
    const { l, r, t, b } = FRAMED_BANDS_IN;
    const inner = (pg.pageSetup.width - l - r) / (pg.pageSetup.height - t - b);
    expect(inner).toBeCloseTo(ASPECT, 6);
  });

  it("negative control: the size the user typed is honoured, however short the plots", () => {
    const pg = framedPage(falcon, 4.35, null)!;
    expect(pg.pageSetup.width).toBe(4.35);
    expect(plotIn(pg)).toBeLessThan(LEAST_PLOT_IN);
    expect(framedPage(falcon, 4.35, 3.05)!.pageSetup.height).toBe(3.05);
  });

  it("a page that already has tall plots keeps today's size", () => {
    const tall = falcon.map((p) => ({ ...p, frameRect: { ...p.frameRect!, height: 0.9 } }));
    expect(framedPage(tall, null, null)!.pageSetup.width).toBeCloseTo(4.35, 6);
  });

  it("is capped: eight rows do not become a poster", () => {
    const rows = Array.from({ length: 8 }, (_, i) =>
      panel({ row: i, col: 0, frameRect: { left: 0, top: i / 8, width: 1, height: 0.1 }, layoutAspect: 1 }));
    const pg = framedPage(rows, null, null)!;
    expect(pg.pageSetup.width).toBeLessThanOrEqual(FRAMED_MAX_IN.w + 1e-9);
    expect(pg.pageSetup.height).toBeLessThanOrEqual(FRAMED_MAX_IN.h + 1e-9);
    expect(plotIn(pg)).toBeLessThan(LEAST_PLOT_IN);
  });

  it("an inset does not count: a small inset does not make the page grow", () => {
    const big = [panel({ row: 0, col: 0, frameRect: { left: 0, top: 0, width: 1, height: 1 }, layoutAspect: 1.5 }),
      panel({ row: 0, col: 0, inset: { parent: 0 }, frameRect: { left: 0.6, top: 0.1, width: 0.3, height: 0.05 }, layoutAspect: 1.5 })];
    expect(framedPage(big, null, null)!.pageSetup.width).toBeCloseTo(3 + FRAMED_BANDS_IN.l + FRAMED_BANDS_IN.r, 6);
  });
});

describe("Export page, size only an aspect", () => {
  const derived = { width: 6, height: 6 / 1.431, unit: "in" as const, margins: { left: 0, right: 0, top: 0, bottom: 0 }, aspectDerived: true };
  it("is made tall enough for the least plot height, at the page's own aspect", () => {
    const pg = readablePage(falcon, derived);
    expect(pg.width / pg.height).toBeCloseTo(1.431, 6);
    expect(Math.min(...falcon.map((p) => p.pageRect!.height * pg.height))).toBeCloseTo(LEAST_PLOT_IN, 6);
  });
  it("negative control: a size the user set stays", () => {
    expect(readablePage(falcon, { ...derived, aspectDerived: false })).toEqual({ ...derived, aspectDerived: false });
  });
});
