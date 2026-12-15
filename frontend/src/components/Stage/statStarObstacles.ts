// What a page star must stay clear of on the stage: each drawn box's whiskers, caps, body and I-beam, in canvas px (y DOWN, as painted).
// The export reads the same things off its axes (`calc/figure_star_obstacles.py`).
import { boxGlyph, type BoxStyle, type GlyphStat } from "../../lib/boxGlyph";
import type { StarRect } from "./statStarLayout";

/** Half a stroke: the room a one-pixel line takes either side of its centre. */
const HALF = 0.75;

/** The rectangles (px, y down) of the box at pixel `cx` with half width `hw`, drawn as `style` with caps `cap` % of the half width. */
export function boxRects(s: GlyphStat, cx: number, hw: number, style: BoxStyle, cap: number, vy: (v: number) => number): StarRect[] {
  const g = boxGlyph(s, cx, hw, style, cap);
  const out: StarRect[] = [];
  for (const line of [...g.whiskers, ...g.caps, ...g.ibeam]) {
    for (let k = 1; k < line.length; k++) {
      const [a, b] = [line[k - 1], line[k]];
      out.push([Math.min(a[0], b[0]) - HALF, Math.min(vy(a[1]), vy(b[1])) - HALF, Math.max(a[0], b[0]) + HALF, Math.max(vy(a[1]), vy(b[1])) + HALF]);
    }
  }
  if (g.body) {
    const ys = g.body.map((p) => vy(p[1]));
    const xs = g.body.map((p) => p[0]);
    out.push([Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)]);
  }
  return out;
}
