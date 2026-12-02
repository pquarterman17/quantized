// "Export figure" for a multi-panel Origin page whose PAGE SIZE did not decode (SOP_meas Graph4: every layer's
// frame decodes, the page does not). "Export page" refuses such a page, because it places panels at their
// page position and never invents a page size. This module lays the SAME decoded frames out the way the screen
// does (`spatialPixelRects`' "frames" fit: the frames' bounding box, letterboxed, each frame the PLOT area of
// its panel) on a figure whose size is the USER's answer, or, left blank, one derived from the frames' own
// aspect. No Origin page size is claimed or invented; the figure is just as large as the export dialog says.
//
// The frame is the plot-area box and the axis labels sit outside it, so the figure keeps a band of inches for
// them on every side (`FRAMED_BANDS_IN`); the screen measures the same bands from uPlot (`spatialFrameFit.ts`).
// The output is each panel with a `pageRect` set, so `buildSpatialPageRequest` (the page export, unchanged)
// draws it through the same `/api/export/figure-page` route.

import { defaultPageSetup } from "./pageGeometry";
import type { SpatialPanel } from "./multipanel";
import { spatialGridSize } from "./multipanel";
import { fittedLayoutRect } from "./panelLayout";
import type { PageSetup } from "./pagesetup";

/** Inches kept outside the frames for tick labels and axis titles: left, top, right, bottom. */
export const FRAMED_BANDS_IN = { l: 0.8, t: 0.25, r: 0.55, b: 0.7 };
/** Width per grid column when the user leaves the size blank. */
export const FRAMED_COLUMN_IN = 3;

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

/** The panels with `pageRect` laid on a `widthIn` x `heightIn` figure (blank = derived from the frames), and the
 *  figure's page model. Null when the frames are not trusted. */
export function framedPage(
  panels: readonly SpatialPanel[],
  widthIn?: number | null,
  heightIn?: number | null,
): { panels: SpatialPanel[]; pageSetup: PageSetup } | null {
  if (!canExportFramedPage(panels)) return null;
  const aspect = panels[0].layoutAspect as number;
  const { l, t, r, b } = FRAMED_BANDS_IN;
  let w = good(widthIn ?? undefined) ? (widthIn as number) : null;
  let h = good(heightIn ?? undefined) ? (heightIn as number) : null;
  if (w === null && h === null) w = spatialGridSize(panels).cols * FRAMED_COLUMN_IN + l + r;
  if (w === null) w = Math.max(0.01, (h as number) - t - b) * aspect + l + r;
  if (h === null) h = Math.max(0.01, w - l - r) / aspect + t + b;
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
