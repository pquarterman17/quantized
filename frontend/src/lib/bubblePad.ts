// Axis padding for bubble (size-by) series: an autoscaled axis runs exactly to
// the data, so an edge bubble is cut in half by the plot frame; Origin pads
// the axis to fit the largest bubble (measured: X [0, 10] -> [-0.68, 10.46]).
// `padBubbleScales` is lazy: reached only through `marksImpl` (the size-by chunk). `padMarkerScales` is the same room for
// the plain markers of any series (eager, one wrapper per autoscaled scale): a marker on the first or last point, or on the
// range's floor, is not cut in half by the frame; on a log scale the room is measured in decades.
//
// A bubble's diameter is in CSS px, so the data-space margin depends on the
// plot's pixel size: the margin `m` (data units) must satisfy
// `m = radiusPx * (span + 2m) / sizePx`, solved by fixed-point iteration.
// Only an AUTOSCALED, non-log axis is padded: a fixed limit stays what the
// user typed, and a zoom (a range that does not cover every bubble centre)
// keeps its bounds.

import type uPlot from "uplot";

import type { ColorScatterSpec } from "./colorscatter";
import { uplotDefault as uplotDefaultRange } from "./uplotErrorRange";

/** The largest bubble radius (CSS px) among `specs`. */
export function maxBubbleRadius(specs: Iterable<ColorScatterSpec>): number {
  let d = 0;
  for (const s of specs) for (const v of s.diam ?? []) if (v != null && v > d) d = v;
  return d / 2;
}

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

/** uPlot's own Y autoscale for a plain range: a 10 % soft pad that never
 *  crosses zero (`rangeNum(min, max, 0.1, true)`), kept local so this lazy
 *  chunk imports nothing from the eager bundle. */
function softPad(min: number, max: number): [number, number] {
  const pad = (max - min || Math.abs(max) || 1) * 0.1;
  return [min < 0 ? min - pad : Math.max(0, min - pad), max >= 0 ? max + pad : Math.min(0, max + pad)];
}

/** Wrap `scales.x` / `scales.y` so their autoscale leaves room for the biggest
 *  bubble. A fixed limit (`xFixed`, or `fixedYScale`'s static pair) is left
 *  alone. Mutates `scales`. */
export function padBubbleScales(scales: uPlot.Scales, sized: Map<number, ColorScatterSpec>, xFixed = false): void {
  const radius = maxBubbleRadius(sized.values());
  if (!sized.size || radius <= 0) return;
  for (const key of ["x", "y"] as const) {
    const sc = scales[key];
    if (!sc || (sc.distr as number) === 3 || Array.isArray(sc.range) || (key === "x" && xFixed)) continue;
    const inner = sc.range as uPlot.Range.Function | undefined;
    sc.range = (u, min, max, k) => {
      const base: uPlot.Range.MinMax =
        typeof inner === "function" ? inner(u, min, max, k) : key === "x" ? [min as number, max as number] : softPad(min as number, max as number);
      const [lo, hi] = base;
      if (lo == null || hi == null) return base;
      // The data extent of the visible sized series on this scale.
      let dmin = Infinity;
      let dmax = -Infinity;
      for (const col of sized.keys()) {
        const s = u.series[col];
        if (!s || s.show === false || (key === "y" && (s.scale ?? "y") !== "y")) continue;
        const ys = u.data[col];
        const vs = key === "x" ? u.data[0] : ys;
        vs?.forEach((v, r) => {
          if (v == null || !Number.isFinite(v) || ys?.[r] == null) return;
          if (v < dmin) dmin = v;
          if (v > dmax) dmax = v;
        });
      }
      if (dmin > dmax || lo > dmin || hi < dmax) return base; // none drawn, or a zoomed view
      const dpr = typeof window !== "undefined" ? window.devicePixelRatio || 1 : 1;
      const bb = u.bbox as { width?: number; height?: number } | undefined;
      const px = key === "x" ? (bb?.width ? bb.width / dpr : u.width - 80) : bb?.height ? bb.height / dpr : u.height - 70;
      return padForRadius(lo, hi, dmin, dmax, radius, px);
    };
  }
}

/** CSS px kept clear between a marker's edge and the frame line (half the line's width and more; the export's `CLEAR_PT`). */
const MARKER_CLEAR_PX = 2;

/** The marker radius (CSS px) and the data extent of the shown series of `u` that draw point markers on scale `key`
 *  (`x`: every one). A series that draws none (`points.show` off, or only the isolated-point filter) does not count. */
function markerExtent(u: uPlot, key: string, log: boolean): { r: number; dmin: number; dmax: number } | null {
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
      if (v == null || !Number.isFinite(v) || ys?.[row] == null || (log && v <= 0)) return;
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
    sc.range = (u, min, max, k) => {
      const base: uPlot.Range.MinMax = typeof inner === "function" ? inner(u, min, max, k) : uplotDefaultRange(u, min, max, k, key === "x");
      const [lo, hi] = base;
      const m = lo == null || hi == null || (log && (lo <= 0 || hi <= 0)) ? null : markerExtent(u, key, log);
      if (!m || lo == null || hi == null) return base;
      const slack = 1e-9 * Math.max(Math.abs(lo), Math.abs(hi));
      if (lo > m.dmin + slack || hi < m.dmax - slack) return base; // a zoomed view
      const dpr = typeof window !== "undefined" ? window.devicePixelRatio || 1 : 1;
      const bb = u.bbox as { width?: number; height?: number } | undefined;
      const px = key === "x" ? (bb?.width ? bb.width / dpr : u.width - 80) : bb?.height ? bb.height / dpr : u.height - 70;
      if (!log) return padForRadius(lo, hi, m.dmin, m.dmax, m.r, px);
      const [a, b] = padForRadius(Math.log10(lo), Math.log10(hi), Math.log10(m.dmin), Math.log10(m.dmax), m.r, px);
      return [10 ** a, 10 ** b];
    };
  }
}
