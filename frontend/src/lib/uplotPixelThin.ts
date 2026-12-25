// A plot with very many point markers draws each one once per device pixel (SOP_meas Graph57: 107,473 rows x 13 series, about 1.4 million
// markers; the canvas needed minutes inside one path with that many subpaths). Of the markers of one series that land on the same device
// pixel only the first is drawn: same shape, same size, same opaque colours, so the second covers the first up to a sub-pixel shift of its
// edge. Only the DRAWING changes; the data, the fits and the cursor readout never see this.
//
// It is a uPlot `points.filter` laid over whatever filter the series has (a symbol skip), so the circle of uPlot, the glyph builder and
// the other shapes all take it. A plot below `THIN_ABOVE` markers in all gets the filter of the series back unchanged: the same canvas
// calls as before. A translucent marker or a translucent series adds up where two overlap, so it is never thinned.
//
// Lazy: the region-decor startup chunk (`uplotPointClip.loopPoints`).

import type uPlot from "uplot";
import { glyphCentre } from "./markers";
import { plotRatio } from "./plotRatio";

/** Rows (markers) in all shown, marker-drawing series from which a series is thinned. */
export const THIN_ABOVE = 20000;
const MAX_CELLS = 1 << 26; // a grid larger than this (a very large canvas) is not thinned

type Filter = (u: uPlot, sidx: number, show: boolean, gaps?: number[][] | null) => number[] | null;

/** `p` with its filter thinned to one marker per device pixel when the plot is large. A translucent marker is returned as it is. */
export function thinPoints(p: uPlot.Series.Points): uPlot.Series.Points {
  if (typeof p.fill === "string" && p.fill.includes("color-mix(")) return p;
  const base = typeof p.filter === "function" ? (p.filter as Filter) : null;
  const margin = (Math.max(p.size ?? 5, 5) + 2) * plotRatio(); // a marker this far outside the plot leaves no ink
  const filter: Filter = (u, sidx, show, gaps) => {
    const own = base ? base(u, sidx, show, gaps) : null;
    if (!u.series || !u.bbox) return own; // not a drawn plot (a stand-in that only carries data)
    let total = 0;
    for (let i = 1; i < u.series.length; i++) {
      const s = u.series[i];
      if (s.show && (s.points as { qzThin?: boolean } | undefined)?.qzThin) total += (u.data[i] as ArrayLike<unknown>).length;
    }
    if (total <= THIN_ABOVE || u.series[sidx].alpha !== 1) return own;
    const { left, top, width, height } = u.bbox;
    const w = Math.ceil(width + 2 * margin) + 1;
    const h = Math.ceil(height + 2 * margin) + 1;
    if (w * h > MAX_CELLS) return own;
    const seen = new Uint8Array(w * h);
    const xs = u.data[0] as ArrayLike<number | null | undefined>;
    const ys = u.data[sidx] as ArrayLike<number | null | undefined>;
    const scale = u.series[sidx].scale ?? "y";
    const out: number[] = [];
    const n = own ? own.length : ys.length;
    for (let k = 0; k < n; k++) {
      const i = own ? own[k] : k;
      const x = xs[i];
      const y = ys[i];
      if (x == null || y == null || !Number.isFinite(x) || !Number.isFinite(y)) continue;
      const [gx, gy] = glyphCentre(u, x, y, scale); // on the canvas, turned plot or not
      const cx = Math.round(gx - left + margin);
      const cy = Math.round(gy - top + margin);
      if (!(cx >= 0 && cx < w && cy >= 0 && cy < h)) continue;
      const cell = cy * w + cx;
      if (seen[cell]) continue;
      seen[cell] = 1;
      out.push(i);
    }
    return out;
  };
  return { ...p, filter, qzThin: true } as uPlot.Series.Points;
}
