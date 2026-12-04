// Which pieces of a contour ring are contour. d3-contour closes a region's ring along the grid's border and along a gap of
// missing cells (it reads a missing sample as below every level), and matplotlib draws neither: it contours only the quads
// whose four corners have data. So a ring is cut into segments, and a segment is kept only when it lies in such a quad (a
// piece that sticks out past the outermost samples is shortened to them); a segment that runs along a quad's side is kept
// only when the quads on both sides of that side have data. Pure; works in the grid's index space.

import type { ContourRing, Point } from "./contour";

const EPS = 1e-6;

/** The kept pieces (polylines, in the ring's own coordinates) of `rings`, for samples `grid[j][i]` at `(xAxis[i], yAxis[j])`
 *  (null or NaN = no data). A kept piece may be a whole ring. */
export function keepContourPieces(rings: readonly ContourRing[], xAxis: readonly number[], yAxis: readonly number[], grid: readonly (readonly (number | null)[])[]): Point[][] {
  const nx = xAxis.length;
  const ny = yAxis.length;
  if (nx < 2 || ny < 2) return [];
  const dx = (xAxis[nx - 1] - xAxis[0]) / (nx - 1);
  const dy = (yAxis[ny - 1] - yAxis[0]) / (ny - 1);
  const has = (i: number, j: number) => { const v = grid[j]?.[i]; return v != null && v === v; };
  const quad = (i: number, j: number) => i >= 0 && j >= 0 && i < nx - 1 && j < ny - 1 && has(i, j) && has(i + 1, j) && has(i, j + 1) && has(i + 1, j + 1);
  // the sample hull in index space: sample i sits at i + 0.5
  const lo = [0.5, 0.5];
  const hi = [nx - 0.5, ny - 0.5];
  const toIdx = ([x, y]: Point): Point => [(x - xAxis[0]) / dx + 0.5, (y - yAxis[0]) / dy + 0.5];
  const toData = ([u, v]: Point): Point => [xAxis[0] + (u - 0.5) * dx, yAxis[0] + (v - 0.5) * dy];
  const onLattice = (t: number) => Math.abs(t - 0.5 - Math.round(t - 0.5)) < EPS;

  /** The part of segment a-b inside the hull, or null. */
  const clip = (a: Point, b: Point): [Point, Point] | null => {
    let t0 = 0;
    let t1 = 1;
    for (let k = 0; k < 2; k++) {
      const d = b[k] - a[k];
      // a[k] + t d >= lo[k]  and  a[k] + t d <= hi[k]
      for (const [num, den] of [[lo[k] - a[k], d], [a[k] - hi[k], -d]] as const) {
        if (Math.abs(den) < EPS) { if (num > EPS) return null; continue; }
        const t = num / den;
        if (den > 0) t0 = Math.max(t0, t); else t1 = Math.min(t1, t);
      }
    }
    if (t1 - t0 < EPS) return null;
    const at = (t: number): Point => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
    return [at(t0), at(t1)];
  };

  const keepSeg = (a: Point, b: Point): boolean => {
    const along = (axis: 0 | 1) => {
      // runs along the lattice line `c` (axis 0: a column of samples), spanning the other coordinate
      const c = a[axis];
      const o = 1 - axis;
      const first = Math.floor(Math.min(a[o], b[o]) - 0.5 + EPS);
      const last = Math.ceil(Math.max(a[o], b[o]) - 0.5 - EPS) - 1;
      const k = Math.round(c - 0.5);
      for (let m = first; m <= last; m++) {
        if (axis === 0 ? !(quad(k - 1, m) && quad(k, m)) : !(quad(m, k - 1) && quad(m, k))) return false;
      }
      return true;
    };
    if (Math.abs(a[0] - b[0]) < EPS && onLattice(a[0])) return along(0);
    if (Math.abs(a[1] - b[1]) < EPS && onLattice(a[1])) return along(1);
    return quad(Math.floor((a[0] + b[0]) / 2 - 0.5), Math.floor((a[1] + b[1]) / 2 - 0.5));
  };

  const out: Point[][] = [];
  for (const ring of rings) {
    let cur: Point[] = [];
    const flush = () => { if (cur.length > 1) out.push(cur.map(toData)); cur = []; };
    for (let k = 0; k + 1 < ring.length; k++) {
      const seg = clip(toIdx(ring[k]), toIdx(ring[k + 1]));
      if (!seg || !keepSeg(seg[0], seg[1])) { flush(); continue; }
      const last = cur[cur.length - 1];
      if (!last || Math.abs(last[0] - seg[0][0]) > EPS || Math.abs(last[1] - seg[0][1]) > EPS) { flush(); cur.push(seg[0]); }
      cur.push(seg[1]);
    }
    flush();
  }
  return out;
}
