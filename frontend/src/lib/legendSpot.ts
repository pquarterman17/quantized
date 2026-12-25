// Where a legend box may stand: the nearest spot to the one it wants that covers no text. The ONE placing rule of every
// legend that keeps a place, on screen and in the export (`calc/figure_legend_spot.py`, the same arithmetic, pinned by
// tests/fixtures/wire/legend_spot.json). A box is always whole on its `region` (the frame it stands in, else the stage). It
// takes, in this order: the spot it wants, brought onto the region, when it covers no text there; the nearest spot that covers none; the
// spot it wants, when every spot covers a text. A box that wants to stand clear of the plot area takes, before the second, the nearest
// spot that covers neither; one put over the plot area stays over it. Pure; any unit, either direction of y.

/** x0, y0, x1, y1. */
export type Box = readonly [number, number, number, number];

const TOUCH = 1e-6; // rounding: boxes that only share an edge do not overlap
const SLABS = 16; // a circle as so many flat boxes

const hits = (x: number, y: number, w: number, h: number, boxes: readonly Box[]): boolean =>
  boxes.some((b) => x < b[2] - TOUCH && b[0] < x + w - TOUCH && y < b[3] - TOUCH && b[1] < y + h - TOUCH);

const clamp = (v: number, lo: number, hi: number): number => Math.min(Math.max(v, lo), Math.max(lo, hi));

/** The spot of `region` nearest to `want` that covers none of `boxes`, or null. Each direction it had to move in ends at the
 *  region's edge or `gap` beside a box, so those are the only places to look at. */
function nearest(want: readonly [number, number], size: readonly [number, number], region: Box, boxes: readonly Box[], gap: number): [number, number] | null {
  const at = [0, 1].map((k) => {
    const lo = region[k]!, hi = region[k + 2]! - size[k]!;
    if (hi < lo - 1e-9) return [];
    const vals = [clamp(want[k]!, lo, hi), ...boxes.flatMap((b) => [b[k]! - gap - size[k]!, b[k + 2]! + gap])];
    return [...new Set(vals.filter((v) => v >= lo - 1e-6 && v <= hi + 1e-6).map((v) => Math.round(v * 1e6) / 1e6))].sort((a, b) => a - b);
  });
  let best: [number, number] | null = null;
  let least = Infinity;
  for (const x of at[0]!) for (const y of at[1]!) {
    const far = Math.round(((x - want[0]) ** 2 + (y - want[1]) ** 2) * 1000) / 1000;
    if (far < least && !hits(x, y, size[0], size[1], boxes)) [best, least] = [[x, y], far]; // a tie: the least x, then the least y
  }
  return best;
}

/** `[x, y, covers]`: the low corner of a `size` box in `region`, as near to `want` as the rule allows. `covers`: 0 nothing, 1 the
 *  plot area, 2 a text, or it is larger than the region. `texts` are never covered while a spot is free of them; `plots` (the plot area)
 *  only by a box that wants to, or when no spot is free of both. `aside`: it is to stand clear of it whatever it wants (the app's choice). */
export function freeSpot(
  want: readonly [number, number], size: readonly [number, number], region: Box, texts: readonly Box[], plots: readonly Box[] = [], gap = 0, aside = false,
): [number, number, 0 | 1 | 2] {
  const [w, h] = size;
  const x = clamp(want[0], region[0], region[2] - w), y = clamp(want[1], region[1], region[3] - h);
  const whole = w <= region[2] - region[0] + 1e-9 && h <= region[3] - region[1] + 1e-9;
  const clear = plots.length > 0 && (aside || !hits(want[0], want[1], w, h, plots)); // does it want to stand clear of the plot area?
  const clearOf = clear ? [...texts, ...plots] : texts;
  if (whole && !hits(x, y, w, h, clearOf)) return [x, y, 0];
  const off = nearest(want, size, region, clearOf, gap);
  if (off) return [...off, 0];
  const over = clear ? nearest(want, size, region, texts, gap) : null;
  return over ? [...over, 1] : [x, y, 2];
}

/** The circle in the square at (`left`, `top`) of side `side` as flat boxes, each as wide as the circle is at its middle. */
export function discBoxes(left: number, top: number, side: number): Box[] {
  const r = side / 2, high = side / SLABS, cx = left + r, cy = top + r;
  return Array.from({ length: SLABS }, (_, k): Box => {
    const mid = (k + 0.5) * high - r;
    const half = Math.sqrt(r * r - mid * mid);
    return [cx - half, cy + mid - high / 2, cx + half, cy + mid + high / 2];
  });
}
