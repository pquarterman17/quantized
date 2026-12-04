// Where a shaded region stands on a plot, in ONE place for the drawing (`uplotRegionShades.drawRegionShades`, canvas px) and for
// the pointer (`components/Stage/curveDoubleClick`, CSS px of the plot area): a double-click on a shade opens its popup, so the
// click and the paint must agree on what the shade covers (plan item 56, P76). Pure and uPlot-free but for the two methods it
// reads from the plot.
import type uPlot from "uplot";

import type { RegionShade } from "./types";

type Area = { left: number; top: number; width: number; height: number };
type Scaler = Pick<uPlot, "valToPos"> & { scales: uPlot["scales"] };

/** A shade's box on `u`: x and y spans in the unit of `area` (canvas px with `px` true, CSS px of the plot area with it false).
 *  A side with no position on a positive-only scale (log, reciprocal) runs from the plot's left edge or floor; a full-height
 *  shade spans the whole height whatever the y scale; null when nothing of it can be placed. */
export function shadeBox(u: Scaler, s: RegionShade, area: Area, px: boolean): { x: [number, number]; y: [number, number] } | null {
  if (![s.x1, s.x2].every(Number.isFinite)) return null;
  if (!s.fullHeight && ![s.y1, s.y2].every(Number.isFinite)) return null;
  const yScale = s.axis === 1 && u.scales.y2 != null ? "y2" : "y";
  const xa0 = u.valToPos(s.x1, "x", px);
  const xb0 = u.valToPos(s.x2, "x", px);
  if (!Number.isFinite(xa0) && !Number.isFinite(xb0)) return null;
  const xa = Number.isFinite(xa0) ? xa0 : area.left;
  const xb = Number.isFinite(xb0) ? xb0 : area.left;
  if (s.fullHeight) return { x: [xa, xb], y: [area.top, area.top + area.height] };
  const floor = area.top + area.height;
  const ya = u.valToPos(s.y1, yScale, px);
  const yb = u.valToPos(s.y2, yScale, px);
  if (!Number.isFinite(ya) && !Number.isFinite(yb)) return null;
  return { x: [xa, xb], y: [Number.isFinite(ya) ? ya : floor, Number.isFinite(yb) ? yb : floor] };
}

/** The topmost (last drawn) shade whose box holds the plot-area CSS point (x, y), or null. */
export function shadeAt(u: Scaler, shades: readonly RegionShade[], at: { x: number; y: number }, area: Area): RegionShade | null {
  for (let i = shades.length - 1; i >= 0; i--) {
    const b = shadeBox(u, shades[i]!, area, false);
    if (b && at.x >= Math.min(...b.x) && at.x <= Math.max(...b.x) && at.y >= Math.min(...b.y) && at.y <= Math.max(...b.y)) return shades[i]!;
  }
  return null;
}
