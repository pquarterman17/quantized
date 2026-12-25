// "Export figure" for a multi-panel Origin page: the figure as the screen shows it, whether the PAGE SIZE decoded or
// not ("Export page" places panels at their page position, and refuses a page without a size). A page size the USER
// set is honoured instead (`figureUsesFrames`). This module lays the decoded frames out the way the screen
// does (`spatialPixelRects`' "frames" fit: the frames' bounding box, letterboxed, each frame the PLOT area of
// its panel) on a figure whose size is the USER's answer, or, left blank, one derived from the frames' own
// aspect. No Origin page size is claimed or invented; the figure is just as large as the export dialog says.
//
// The frame is the plot-area box and the axis labels sit outside it, so the figure keeps a band of inches for
// them on every side (`FRAMED_BANDS_IN`); the screen measures the same bands from uPlot (`spatialFrameFit.ts`).
// The output is each panel with a `pageRect` set, so `buildSpatialPageRequest` (the page export, unchanged)
// draws it through the same `/api/export/figure-page` route.

import { aboveHeight, SHARE } from "./legendAboveRoom";
import { ratioOf, tickOf } from "./originTextSize";
import { defaultPageSetup } from "./pageGeometry";
import type { SpatialPanel } from "./multipanel";
import { spatialGridSize } from "./multipanel";
import { fittedLayoutRect, pageValidRects } from "./panelLayout";
import type { PageSetup } from "./pagesetup";

/** Inches kept outside the frames for tick labels and axis titles: left, top, right, bottom. */
export const FRAMED_BANDS_IN = { l: 0.8, t: 0.25, r: 0.55, b: 0.7 };
/** Width per grid column when the user leaves the size blank. */
export const FRAMED_COLUMN_IN = 3;

/** The least height of a panel's plot (its frame) in inches, insets apart: below it a wide panel's y title and legend
 *  have no room (falcon `fig_data`, two panels three times as wide as high, got 1 in each). A derived size grows, its
 *  aspect kept, until the lowest plot has it. */
export const LEAST_PLOT_IN = 1.8;
/** The most a derived size grows to: a page of eight rows stays a page, not a poster. A size already past it stays. */
export const FRAMED_MAX_IN = { w: 12, h: 10 };

const good = (v: number | undefined): v is number => v != null && Number.isFinite(v) && v > 0;

/** True when every panel has a trusted decoded frame and all agree on the layout aspect. */
export function canExportFramedPage(panels: readonly SpatialPanel[] | null): boolean {
  if (!panels || panels.length === 0) return false;
  const aspect = panels[0].layoutAspect;
  return good(aspect) && panels.every((p) => {
    const f = p.frameRect;
    return !!f && good(f.width) && good(f.height) && Number.isFinite(f.left) && Number.isFinite(f.top)
      && p.layoutAspect != null && Math.abs(p.layoutAspect - aspect) <= 1e-9;
  });
}

/** True when "Export figure" draws the frames as the screen does: always, when they are trusted, unless the user set a
 *  page size. A size that only carries Origin's ASPECT (`aspectDerived`) is no reason to leave the screen's layout:
 *  at its 6 in default every title of a 3-column page ran off the edge. */
export function figureUsesFrames(panels: readonly SpatialPanel[] | null, pageSetup: PageSetup | null): boolean {
  return canExportFramedPage(panels) && !(panels && pageSetup && !pageSetup.aspectDerived && pageValidRects(panels));
}

/** The size "Export page" draws at. A size the user set stays. One that only carries Origin's aspect is made wide enough
 *  for the panels to read: the width per grid column "Export figure" uses, and room for the axis labels in the page's
 *  own left and bottom margins, as far as half as wide again. Panels keep their page position at any size. */
export function readablePage(panels: readonly SpatialPanel[], pageSetup: PageSetup): PageSetup {
  const rects = pageValidRects(panels);
  if (!rects || !pageSetup.aspectDerived || pageSetup.unit !== "in") return pageSetup;
  const left = Math.min(...rects.map((r) => r.left));
  const right = Math.max(...rects.map((r) => r.left + r.width));
  const below = 1 - Math.max(...rects.map((r) => r.top + r.height));
  const aspect = pageSetup.width / pageSetup.height;
  const columns = (spatialGridSize(panels).cols * FRAMED_COLUMN_IN) / (right - left);
  const labels = Math.max(FRAMED_BANDS_IN.l / Math.max(left, 1e-6), (FRAMED_BANDS_IN.b * aspect) / Math.max(below, 1e-6));
  const width = Math.max(pageSetup.width, columns, Math.min(labels, columns * 1.5));
  // the least plot height, within the cap (a derived page only: the user's own size never comes through here)
  const lowest = Math.min(...rects.filter((_, i) => !panels[i].inset).map((r) => r.height), 1);
  const cap = Math.max(width, Math.min(FRAMED_MAX_IN.w, FRAMED_MAX_IN.h * aspect));
  const tall = Math.min(cap, (LEAST_PLOT_IN * aspect) / lowest);
  const grown = Math.max(width, tall);
  return { ...pageSetup, width: grown, height: grown / aspect };
}

const LEGEND_PT = 10; // a legend's text in the export where the page names no size of its own
const NOTE_IN = 0.06; // over and under a legend above its frame

/** The inches a legend above the frame of a top-row panel needs over it, as the screen gives it room (`withAboveLegends`); one too tall
 *  for its place stands inside and needs none. `laid`: the page without that room. */
function aboveBand(panels: readonly SpatialPanel[], laid: { panels: SpatialPanel[]; pageSetup: PageSetup }): number {
  const top = Math.min(...panels.filter((p) => !p.inset).map((p) => p.frameRect!.top));
  return Math.max(0, ...laid.panels.map((p) => {
    if (p.inset || p.showLegend === false || p.frameRect!.top > top + 1e-3) return 0;
    const pt = p.originText?.legend ? LEGEND_PT * ratioOf(p.originText.legend, tickOf(p.originText)) : LEGEND_PT;
    const wide = p.pageRect!.width * laid.pageSetup.width, most = SHARE * p.pageRect!.height * laid.pageSetup.height;
    // at the size it will be drawn above at: its own, else as small as 70 %
    const needs = [1, 0.9, 0.8, 0.7].map((k) => aboveHeight(p, Object.values(p.seriesLabels ?? {}), (k * pt) / 72, wide));
    return (needs.find((need) => need > 0 && need <= most) ?? -NOTE_IN) + NOTE_IN;
  }));
}

/** The panels with `pageRect` laid on a `widthIn` x `heightIn` figure (blank = derived from the frames), and the
 *  figure's page model. Null when the frames are not trusted. */
export function framedPage(
  panels: readonly SpatialPanel[],
  widthIn?: number | null,
  heightIn?: number | null,
): { panels: SpatialPanel[]; pageSetup: PageSetup } | null {
  if (!canExportFramedPage(panels)) return null;
  const laid = layFrames(panels, widthIn, heightIn, 0);
  const over = aboveBand(panels, laid);
  return over ? layFrames(panels, widthIn, heightIn, over) : laid;
}

/** The frames laid with `over` inches more at the top. */
function layFrames(panels: readonly SpatialPanel[], widthIn: number | null | undefined, heightIn: number | null | undefined, over: number): { panels: SpatialPanel[]; pageSetup: PageSetup } {
  const aspect = panels[0].layoutAspect as number;
  const { l, r, b } = FRAMED_BANDS_IN;
  const t = FRAMED_BANDS_IN.t + over;
  let w = good(widthIn ?? undefined) ? (widthIn as number) : null;
  let h = good(heightIn ?? undefined) ? (heightIn as number) : null;
  const derived = w === null && h === null;
  if (w === null && h === null) w = spatialGridSize(panels).cols * FRAMED_COLUMN_IN + l + r;
  if (w === null) w = Math.max(0.01, (h as number) - t - b) * aspect + l + r;
  if (h === null) h = Math.max(0.01, w - l - r) / aspect + t + b;
  if (derived) {
    // grow, the aspect kept, until the lowest plot has its least height (insets do not count), within the cap
    const lowest = Math.min(...panels.filter((p) => !p.inset).map((p) => p.frameRect!.height), 1);
    const inner = { w: w - l - r, h: h - t - b };
    const want = LEAST_PLOT_IN / (lowest * inner.h);
    const room = Math.min((FRAMED_MAX_IN.w - l - r) / inner.w, (FRAMED_MAX_IN.h - t - b) / inner.h);
    const k = Math.max(1, Math.min(want, room));
    w = inner.w * k + l + r;
    h = inner.h * k + t + b;
  }
  const inner = fittedLayoutRect(aspect, Math.max(0.01, w - l - r), Math.max(0.01, h - t - b));
  const placed = panels.map((p) => {
    const f = p.frameRect!;
    return {
      ...p,
      pageRect: {
        left: (l + inner.left + f.left * inner.width) / w!,
        top: (t + inner.top + f.top * inner.height) / h!,
        width: (f.width * inner.width) / w!,
        height: (f.height * inner.height) / h!,
      },
    };
  });
  return { panels: placed, pageSetup: { width: w, height: h, unit: "in", margins: defaultPageSetup().margins, aspectDerived: true } };
}
