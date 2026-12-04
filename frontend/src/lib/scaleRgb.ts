// The colour rule of a series' own colour scale (`lib/colorScale.ts`), alone and small: the canvas painter (`colorscatterPaint`, which the eager
// colour-scatter module re-exports) needs the rule, but not the palettes, the validators or the map module the resolver imports. Port:
// `calc/figure_color_scale.scale_colors`.

import { type RGB, sampleColormap } from "./colormap";
import type { ResolvedColorScale } from "./colorScale";

/** Place 0..1 of value `v` on the ramp: linear over [lo, hi], or two linear halves around `centre` (inside the range). A degenerate range reads 0. */
function place(v: number, lo: number, hi: number, centre: number | null): number {
  if (hi <= lo) return 0;
  if (centre === null || !(centre > lo && centre < hi)) return (v - lo) / (hi - lo);
  return v <= centre ? (0.5 * (v - lo)) / (centre - lo) : 0.5 + (0.5 * (v - centre)) / (hi - centre);
}

/** The colour of value `v` under `s`: the missing colour (or none) for a value that is not a finite number, the colour under / over beyond an end,
 *  else the ramp at v's place (a level's own colour when there are levels). */
export function scaleRgb(s: ResolvedColorScale, v: number | null | undefined): RGB | null {
  if (v == null || !Number.isFinite(v)) return s.bad;
  if (v < s.lo && s.under) return s.under;
  if (v > s.hi && s.over) return s.over;
  let t = Math.min(1, Math.max(0, place(v, s.lo, s.hi, s.centre)));
  if (s.levels) {
    const k = Math.min(s.levels - 1, Math.floor(t * s.levels));
    t = s.levels === 1 ? 0.5 : k / (s.levels - 1);
  }
  return sampleColormap(s.stops, t);
}
