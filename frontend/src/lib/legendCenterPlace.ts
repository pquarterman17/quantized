// The auto legend's edge spots (top centre, bottom centre, and the middle of the right and left edges), tried only when the best
// CORNER of lib/legendAutoPlace still has curve points (or a table / note) under it. A corner is always crossed by something on
// a plot whose curves run corner to corner, while the middle of an edge is often clear (the export's matplotlib "best" tries these
// spots too). Pure: counts in, a choice out; the CSS (shell.css, `data-lc="nc" | "sc" | "er" | "el"`) does the placing.

export type Center = "nc" | "sc" | "er" | "el";

/** Points under a `w`×`h` box at each edge spot of a `W`×`H` frame. */
export function centerCounts(pts: readonly [number, number][], W: number, H: number, w: number, h: number): Record<Center, number> {
  const c: Record<Center, number> = { nc: 0, sc: 0, er: 0, el: 0 };
  const lo = (W - w) / 2;
  const hi = (W + w) / 2;
  const top = (H - h) / 2;
  const bot = (H + h) / 2;
  for (const [x, y] of pts) {
    if (y < 0 || y > H || x < 0 || x > W) continue;
    if (x >= lo && x <= hi) {
      if (y <= h) c.nc++;
      if (y >= H - h) c.sc++;
    }
    if (y >= top && y <= bot) {
      if (x >= W - w) c.er++;
      if (x <= w) c.el++;
    }
  }
  return c;
}

/** The edge spot to use instead of a corner holding `cornerCount` points: the emptiest, with under half of them
 *  (and the corner holding at least three, within the sticky allowance of lib/legendAutoPlace); null keeps the corner. */
export function pickCenter(counts: Record<Center, number>, cornerCount: number): Center | null {
  if (cornerCount < 3) return null;
  let best: Center = "nc";
  for (const k of ["sc", "er", "el"] as const) if (counts[k] < counts[best]) best = k;
  return counts[best] * 2 < cornerCount ? best : null;
}
