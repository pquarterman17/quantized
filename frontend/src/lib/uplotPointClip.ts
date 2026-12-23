// The clip of a custom marker glyph (lib/markers.ts markerPaths), in the region-decor startup chunk
// (lib/uplotRegionShades.ts) for the eager-bundle budget. uPlot clips the points of its own circle
// builder to the plot area grown by one diameter; a glyph builder returns no clip, so a point beyond
// the axis range was painted over the ticks and labels (SOP_meas Graph4). A result with no clip gets
// one as wide as a glyph reaches: a point whose centre is inside the range still overhangs the frame
// by its radius (as Origin draws it), a point farther out leaves no ink. A draw before the chunk lands
// is unclipped; the next redraw is not.
//
// `loopPoints` is the whole per-series marker config of `buildSeriesDefs`: the unsorted-x fix (every row,
// not uPlot's collapsed window) and the clip, for the custom builder or the built-in circle one.

import type uPlot from "uplot";

import { thinPoints } from "./uplotPixelThin";
import { plotRatio } from "./plotRatio";

export function edgeClip(r: uPlot.Series.Points.Paths | null, u: uPlot, size = 5): uPlot.Series.Points.Paths | null {
  if (!r || r.clip) return r;
  const { left, top, width, height } = u.bbox;
  const m = (size / 2 + 1) * plotRatio(u); // the bbox is in device px, and so is a glyph's radius
  const clip = new Path2D();
  clip.rect(left - m, top - m, width + 2 * m, height + 2 * m);
  return { ...r, clip };
}

type Builder = uPlot.Series.Points.PathBuilder;

/** Every row draws on an unsorted x: uPlot's index window is a binary search that assumes ascending x. Only
 *  rows with an x get a marker (uPlot reads a null x as 0). */
function fullPoints(b: Builder): Builder {
  return (u, sidx, _i0, _i1, filt) => {
    const xs = u.data[0] as ArrayLike<number | null | undefined>;
    // No missing x (the usual case): pass the filter through, never build one per redraw.
    const gap = !Array.prototype.every.call(xs, (v) => Number.isFinite(v));
    return b(u, sidx, 0, xs.length - 1, gap ? (filt ?? Array.from(xs, (_, r) => r)).filter((r) => Number.isFinite(xs[r] as number)) : filt);
  };
}

/** Point-marker config for one series: `p.paths` (or, on an unsorted x, the built-in circle builder
 *  `circles`) with the unsorted-x fix and the edge clip. A sorted circle keeps uPlot's own builder. */
export function loopPoints(p: uPlot.Series.Points, ascending: boolean, circles?: Builder): uPlot.Series.Points {
  if (!p.show) return p;
  p = thinPoints(p); // one marker per device pixel on a plot of very many markers (lib/uplotPixelThin.ts)
  const own = (b: Builder): Builder => (u, ...a) => edgeClip((ascending ? b : fullPoints(b))(u, ...a), u, p.size);
  if (p.paths) return { ...p, paths: own(p.paths) };
  return !ascending && circles ? { ...p, paths: own(circles) } : p;
}
