// Axis padding for bubble (size-by) series: an autoscaled axis runs exactly to
// the data, so an edge bubble is cut in half by the plot frame; Origin pads
// the axis to fit the largest bubble (measured: X [0, 10] -> [-0.68, 10.46]).
// The bubble half (`padBubbleScales`) lives in `bubbleScalePad.ts`: only `marksImpl` (the size-by chunk) calls it. `padMarkerScales` is the same room for
// the plain markers of any series (eager, one wrapper per autoscaled scale): a marker on the first or last point, or on the
// range's floor, is not cut in half by the frame; on a log scale the room is measured in decades,
// on a reciprocal one in 1/x.
//
// A bubble's diameter is in CSS px, so the data-space margin depends on the
// plot's pixel size: the margin `m` (data units) must satisfy
// `m = radiusPx * (span + 2m) / sizePx`, solved by fixed-point iteration.
// Only an AUTOSCALED axis is padded: a fixed limit stays what the
// user typed, and a zoom (a range that does not cover every bubble centre)
// keeps its bounds.

import type uPlot from "uplot";

import { uplotDefault as uplotDefaultRange } from "./uplotErrorRange";
import { plotRatio } from "./plotRatio";
import { reciprocalTransform } from "./reciprocal";

/** `[lo, hi]` widened until every bubble centre in [dmin, dmax] has `radiusPx`
 *  of room, on a plot `sizePx` long. Unchanged when it cannot fit. */
export function padForRadius(lo: number, hi: number, dmin: number, dmax: number, radiusPx: number, sizePx: number): [number, number] {
  if (!(sizePx > 4 * radiusPx) || !(radiusPx > 0)) return [lo, hi];
  for (let i = 0; i < 8; i++) {
    const m = (radiusPx * (hi - lo)) / sizePx;
    lo = Math.min(lo, dmin - m);
    hi = Math.max(hi, dmax + m);
  }
  return [lo, hi];
}

/** `padForRadius` for a reciprocal axis, with the room measured in 1/x (where the axis is linear on screen). Padding
 *  cannot pass 1/x = 0 (x = infinity), so the high end stops at ten times the unpadded one. Unchanged when it cannot
 *  fit. `calc/figure_bubble_pad.py` (`pad_reciprocal`) is the same rule. */
export function padForRadiusReciprocal(lo: number, hi: number, dmin: number, dmax: number, radiusPx: number, sizePx: number): [number, number] {
  const low = 1 / hi;
  const high = 1 / lo;
  const [a, b] = padForRadius(low, high, 1 / dmax, 1 / dmin, radiusPx, sizePx);
  if (a === low && b === high) return [lo, hi];
  return [1 / b, 1 / Math.max(a, low / 10)];
}

/** Whether `sc` is the reciprocal (1/x) scale; probability and offset reciprocal also use `distr: 100`. */
export const isReciprocalScale = (sc: uPlot.Scale): boolean => (sc.fwd as unknown) === reciprocalTransform;

/** CSS px kept clear between a marker's edge and the frame line (half the line's width and more; the export's `CLEAR_PT`). */
const MARKER_CLEAR_PX = 2;

/** The marker radius (CSS px) and the data extent of the shown series of `u` that draw point markers on scale `key`
 *  (`x`: every one). A series that draws none (`points.show` off, or only the isolated-point filter) does not count. */
function markerExtent(u: uPlot, key: string, positive: boolean): { r: number; dmin: number; dmax: number } | null {
  let r = 0;
  let dmin = Infinity;
  let dmax = -Infinity;
  u.series.forEach((s, k) => {
    const pts = s.points;
    if (k === 0 || s.show === false || !pts || (key !== "x" && (s.scale ?? "y") !== key)) return;
    // uPlot turns `points.show` into a function once the plot is built; only a series that draws markers counts.
    if (!(typeof pts.show === "function" ? pts.show(u, k, 0, Math.max(0, u.data[0].length - 1)) : pts.show)) return;
    r = Math.max(r, ((typeof pts.size === "number" ? pts.size : 5) + (pts.width ?? 0)) / 2 + MARKER_CLEAR_PX);
    const ys = u.data[k];
    const vs = key === "x" ? u.data[0] : ys;
    vs?.forEach((v, row) => {
      if (v == null || !Number.isFinite(v) || ys?.[row] == null || (positive && v <= 0)) return;
      if (v < dmin) dmin = v;
      if (v > dmax) dmax = v;
    });
  });
  return r > 0 && dmin <= dmax ? { r, dmin, dmax } : null;
}

/** Wrap the `range` of `scales.x` / `scales.y` / `scales.y2` (when present) so an AUTOSCALED axis leaves room for the marker
 *  radius at each data extreme. A fixed limit (an array range, or `xFixed` / `yFixed`) stays what the user typed, and a zoomed
 *  view (one that does not cover every marker centre) keeps its bounds. `series` (the built series defs) lets a plot that draws no markers
 *  keep its scales untouched. Mutates `scales`; call it after the ranges are set. */
export function padMarkerScales(scales: uPlot.Scales, fixed: { x?: boolean; y?: boolean; y2?: boolean } = {}, series?: readonly uPlot.Series[]): void {
  if (series && !series.some((s, k) => k > 0 && s.points?.show)) return; // none draws markers: the scales stay exactly uPlot's own
  for (const key of ["x", "y", "y2"] as const) {
    const sc = scales[key];
    if (!sc || Array.isArray(sc.range) || fixed[key] || sc.auto === false) continue;
    const inner = sc.range as uPlot.Range.Function | undefined;
    const log = (sc.distr as number) === 3;
    const reciprocal = isReciprocalScale(sc);
    const positive = log || reciprocal;
    sc.range = (u, min, max, k) => {
      const base: uPlot.Range.MinMax = typeof inner === "function" ? inner(u, min, max, k) : uplotDefaultRange(u, min, max, k, key === "x");
      const [lo, hi] = base;
      const m = lo == null || hi == null || (positive && (lo <= 0 || hi <= 0)) ? null : markerExtent(u, key, positive);
      if (!m || lo == null || hi == null) return base;
      const slack = 1e-9 * Math.max(Math.abs(lo), Math.abs(hi));
      if (lo > m.dmin + slack || hi < m.dmax - slack) return base; // a zoomed view
      const dpr = plotRatio(u);
      const bb = u.bbox as { width?: number; height?: number } | undefined;
      const px = key === "x" ? (bb?.width ? bb.width / dpr : u.width - 80) : bb?.height ? bb.height / dpr : u.height - 70;
      if (reciprocal) return padForRadiusReciprocal(lo, hi, m.dmin, m.dmax, m.r, px);
      if (!log) return padForRadius(lo, hi, m.dmin, m.dmax, m.r, px);
      const [a, b] = padForRadius(Math.log10(lo), Math.log10(hi), Math.log10(m.dmin), Math.log10(m.dmax), m.r, px);
      return [10 ** a, 10 ** b];
    };
  }
}
