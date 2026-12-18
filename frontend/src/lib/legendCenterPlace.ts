// The auto legend's two edge-centre spots (top centre, bottom centre), tried only when the best CORNER of
// lib/legendAutoPlace still has curve points under it. A corner is always crossed by something on a plot whose
// curves run corner to corner (one rising, one falling), while the middle of the bottom or top edge is often
// clear (the export's matplotlib "best" tries these spots too). Pure: counts in, a choice out; the CSS
// (shell.css, `data-lc="nc" | "sc"`) does the placing.

export type Center = "nc" | "sc";

/** Points under a `w`×`h` box centred on the top and on the bottom edge of a `W`×`H` frame. */
export function centerCounts(pts: readonly [number, number][], W: number, H: number, w: number, h: number): Record<Center, number> {
  const c: Record<Center, number> = { nc: 0, sc: 0 };
  const lo = (W - w) / 2;
  const hi = (W + w) / 2;
  for (const [x, y] of pts) {
    if (x < lo || x > hi || y < 0 || y > H) continue;
    if (y <= h) c.nc++;
    if (y >= H - h) c.sc++;
  }
  return c;
}

/** The edge-centre spot to use instead of a corner holding `cornerCount` points: one with under half of them
 *  (and the corner holding at least three, within the sticky allowance of lib/legendAutoPlace); null keeps the corner. */
export function pickCenter(counts: Record<Center, number>, cornerCount: number): Center | null {
  if (cornerCount < 3) return null;
  const best: Center = counts.nc <= counts.sc ? "nc" : "sc";
  return counts[best] * 2 < cornerCount ? best : null;
}
