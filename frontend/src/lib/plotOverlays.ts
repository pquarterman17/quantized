// Scatter overlays (gap audit 8, SCAT): a line of fit (with an optional
// confidence / prediction band), a LOWESS smoother and a density ellipse, drawn
// over ANY plotted series. A per-graph setting (`PlotView.overlays`), OFF by
// default (null), saved with the plot and sent to the vector export as
// `overrides.overlays`. The maths is one backend computation
// (`calc/figure_overlays.py`): the live plot posts to `/api/plot/overlays` and
// the export draws the same result, so screen and export agree. The canvas side
// is the lazy `plotOverlaysDraw.ts`. This module is only the eager model.

export type OverlayBand = "none" | "confidence" | "prediction";

export interface PlotOverlays {
  line: { band: OverlayBand; level: number } | null;
  smoother: { span: number } | null;
  /** `kind` absent = "data" (where points fall); "mean" = the confidence ellipse of the group mean. */
  ellipse: { level: number; kind?: EllipseKind } | null;
  /** Per-group centroid marker and convex hull (item 24); absent = off. */
  centroid?: boolean;
  hull?: boolean;
}
export type EllipseKind = "data" | "mean";

export const OVERLAY_LEVELS = [0.68, 0.9, 0.95, 0.99] as const;
export const DEFAULT_OVERLAY_LEVEL = 0.95;
export const DEFAULT_SMOOTHER_SPAN = 0.5;


/** True when at least one overlay is on. */
export function overlaysOn(o: PlotOverlays | null | undefined): o is PlotOverlays {
  return !!o && !!(o.line || o.smoother || o.ellipse || o.centroid || o.hull);
}

/** The wire form (`overrides.overlays`, `POST /api/plot/overlays`): only the
 *  overlays that are on; undefined when none are. */
export function overlaysWire(o: PlotOverlays | null | undefined): Record<string, unknown> | undefined {
  if (!overlaysOn(o)) return undefined;
  return {
    ...(o.line ? { line: { band: o.line.band, level: o.line.level } } : {}),
    ...(o.smoother ? { smoother: { span: o.smoother.span } } : {}),
    ...(o.ellipse ? { ellipse: { level: o.ellipse.level, ...(o.ellipse.kind === "mean" ? { kind: "mean" } : {}) } } : {}),
    ...(o.centroid ? { centroid: true } : {}),
    ...(o.hull ? { hull: true } : {}),
  };
}

/** Why the overlays cannot be drawn on this view at all (the backend refuses the
 *  same cases for the export), or null. Overlays are fitted in data space. */
export function overlayViewRefusal(v: {
  xScale: string;
  yScale: string;
  exchangeXY: boolean;
  waterfall: number;
  waterfallDx: number;
  /** Any series drawn as horizontal bars turns the whole layer (`lib/uplotOrient.ts`). */
  horizontalBars?: boolean;
}): string | null {
  if (v.xScale !== "linear" || v.yScale !== "linear") return "need linear axes (not log or reciprocal)";
  if (v.exchangeXY) return "are not drawn with exchanged X and Y axes";
  if (v.horizontalBars) return "are not drawn on a graph turned by horizontal bars";
  if (v.waterfall !== 0 || v.waterfallDx !== 0) return "are not drawn on a waterfall (its offsets are display-only)";
  return null;
}
