// The curves of `SeriesStyle.connect`, computed in DATA space and sampled the same way the export samples
// them (`calc/figure_connect.py`; both are pinned to `tests/fixtures/wire/connect_paths.json`, which this
// module's test writes): a spline, a monotone (PCHIP) curve, a clamped cubic B-spline, and segments.
//
// Rows are split at every row with no finite X or Y into RUNS; each run is joined alone and the runs are
// handed back separated by one NaN row, so a gap breaks every kind. A curve is returned as dense x / y plus
// `knots`, the positions in it of the original rows (the markers sit there, in the export).
//
//   spline    natural cubic spline through the rows; X strictly monotonic, else refused ("loop").
//   monotone  PCHIP (scipy's Fritsch-Butland weights and its three-point ends): through the rows, never
//             overshooting them; X strictly monotonic, else refused ("loop").
//   bspline   uniform cubic B-spline whose control points are the rows, the end points tripled so the curve
//             starts and ends on the first and last row. It does NOT pass through the others. X may be in
//             any order (the curve is parametric), so a loop or a repeated X is drawn smooth.
//   segmentsN rows joined only inside their group of N (rows 0..N-1, N..2N-1, ...), by ROW index: a gap
//             removes the pair it falls in, never shifts the grouping.
//
// A run shorter than three rows is drawn straight (no cubic exists). Above `SPLINE_MAX_ROWS` finite rows the
// fitted kinds are refused ("long"): the rows are denser than the pixels. A descending X is fitted reversed
// and handed back in row order, so the samples sit at the same X in the export. A refused curve is drawn
// straight, in row order (the caller).

import type { ConnectKind } from "./seriesStyleTypes";

/** Samples per segment: `calc/figure_connect.SUBSTEPS`. */
export const SUBSTEPS = 16;
/** Above this many points a fitted curve is not offered (`calc/figure_connect.SPLINE_MAX_ROWS`). */
export const MAX_FITTED_ROWS = 20000;

type Cell = number | null | undefined;
export interface Dense { x: Float64Array; y: Float64Array; knots: number[] }
export type ConnectRefusal = "loop" | "long" | "short";

const finite = (v: Cell): v is number => v != null && Number.isFinite(v);

function finiteRows(xs: readonly Cell[], ys: readonly Cell[]): number {
  let n = 0;
  for (let i = 0; i < Math.min(xs.length, ys.length); i++) if (finite(xs[i]) && finite(ys[i])) n++;
  return n;
}

/** Why a curve that is a FUNCTION of X (spline, monotone) cannot be drawn for these rows, or null. */
export function functionRefusal(xs: readonly Cell[], ys: readonly Cell[]): ConnectRefusal | null {
  let n = 0;
  let prev = NaN;
  let dir = 0; // +1 ascending, -1 descending: strictly monotonic either way (a cooling or +H to -H sweep)
  for (let i = 0; i < Math.min(xs.length, ys.length); i++) {
    const x = xs[i];
    if (!finite(x) || !finite(ys[i])) continue;
    if (n > 0) {
      const d = Math.sign(x - prev);
      if (d === 0 || (dir !== 0 && d !== dir)) return "loop";
      dir = d;
    }
    prev = x;
    n++;
  }
  return n > MAX_FITTED_ROWS ? "long" : n < 3 ? "short" : null;
}

/** Why `kind` cannot be drawn for these rows (the series is then drawn straight, in row order), or null. */
export function connectRefusal(kind: ConnectKind, xs: readonly Cell[], ys: readonly Cell[]): ConnectRefusal | null {
  if (kind === "spline" || kind === "monotone") return functionRefusal(xs, ys);
  if (kind === "bspline") return finiteRows(xs, ys) > MAX_FITTED_ROWS ? "long" : null;
  return null;
}

/** `[start, length]` of each maximal run of rows with a finite X and Y. */
function runsOf(xs: readonly Cell[], ys: readonly Cell[], n: number): [number, number][] {
  const out: [number, number][] = [];
  for (let i = 0; i < n; ) {
    if (!finite(xs[i]) || !finite(ys[i])) { i++; continue; }
    let j = i;
    while (j + 1 < n && finite(xs[j + 1]) && finite(ys[j + 1])) j++;
    out.push([i, j - i + 1]);
    i = j + 1;
  }
  return out;
}

interface Piece { x: number[]; y: number[]; knots: number[] }

const straight = (x: number[], y: number[]): Piece => ({ x, y, knots: x.map((_, i) => i) });

/** Second derivatives of the natural spline through an ascending run (Thomas algorithm). */
function secondDerivs(x: number[], y: number[]): Float64Array {
  const n = x.length;
  const m = new Float64Array(n);
  const c = new Float64Array(n);
  const d = new Float64Array(n);
  for (let i = 1; i < n - 1; i++) {
    const h0 = x[i] - x[i - 1];
    const h1 = x[i + 1] - x[i];
    const diag = 2 * (h0 + h1) - (i > 1 ? h0 * c[i - 1] : 0);
    c[i] = h1 / diag;
    const rhs = 6 * ((y[i + 1] - y[i]) / h1 - (y[i] - y[i - 1]) / h0);
    d[i] = (rhs - (i > 1 ? h0 * d[i - 1] : 0)) / diag;
  }
  for (let i = n - 2; i >= 1; i--) m[i] = d[i] - c[i] * m[i + 1];
  return m;
}

/** Samples of a curve over an ascending run: `value(i, t, h)` at `x[i] + h * k / SUBSTEPS`, then the last row. */
function sampled(x: number[], y: number[], value: (i: number, xt: number, h: number) => number): Piece {
  const n = x.length;
  const ox: number[] = [];
  const oy: number[] = [];
  const knots: number[] = [];
  for (let i = 0; i < n - 1; i++) {
    const h = x[i + 1] - x[i];
    knots.push(ox.length);
    for (let k = 0; k < SUBSTEPS; k++) {
      const xt = x[i] + (h * k) / SUBSTEPS;
      ox.push(xt);
      oy.push(value(i, xt, h));
    }
  }
  knots.push(ox.length);
  ox.push(x[n - 1]);
  oy.push(y[n - 1]);
  return { x: ox, y: oy, knots };
}

function naturalAscending(x: number[], y: number[]): Piece {
  const m = secondDerivs(x, y);
  return sampled(x, y, (i, xt, h) => {
    const u = x[i + 1] - xt;
    const v = xt - x[i];
    const p = y[i] / h - (m[i] * h) / 6;
    const q = y[i + 1] / h - (m[i + 1] * h) / 6;
    return (m[i] * u ** 3) / (6 * h) + (m[i + 1] * v ** 3) / (6 * h) + p * u + q * v;
  });
}

/** scipy's `_find_derivatives`: the Fritsch-Butland weighted harmonic mean inside, the three-point
 *  formula with its two shape-keeping corrections at the ends (two rows: the chord's slope). */
function pchipSlopes(x: number[], y: number[]): number[] {
  const n = x.length;
  const h = x.slice(1).map((v, i) => v - x[i]);
  const m = h.map((hh, i) => (y[i + 1] - y[i]) / hh);
  if (n === 2) return [m[0], m[0]];
  const d = new Array<number>(n).fill(0);
  for (let k = 1; k < n - 1; k++) {
    if (m[k - 1] * m[k] <= 0) continue; // a turning point or a flat stretch: slope 0
    const w1 = 2 * h[k] + h[k - 1];
    const w2 = h[k] + 2 * h[k - 1];
    d[k] = (w1 + w2) / (w1 / m[k - 1] + w2 / m[k]);
  }
  const edge = (h0: number, h1: number, m0: number, m1: number): number => {
    let e = ((2 * h0 + h1) * m0 - h0 * m1) / (h0 + h1);
    if (Math.sign(e) !== Math.sign(m0)) e = 0;
    else if (Math.sign(m0) !== Math.sign(m1) && Math.abs(e) > 3 * Math.abs(m0)) e = 3 * m0;
    return e;
  };
  d[0] = edge(h[0], h[1], m[0], m[1]);
  d[n - 1] = edge(h[n - 2], h[n - 3], m[n - 2], m[n - 3]);
  return d;
}

function monotoneAscending(x: number[], y: number[]): Piece {
  const d = pchipSlopes(x, y);
  return sampled(x, y, (i, xt, h) => {
    const s = (xt - x[i]) / h;
    const s2 = s * s;
    const s3 = s2 * s;
    return (2 * s3 - 3 * s2 + 1) * y[i] + (s3 - 2 * s2 + s) * h * d[i] + (-2 * s3 + 3 * s2) * y[i + 1] + (s3 - s2) * h * d[i + 1];
  });
}

/** A run fitted by `asc` (which needs ascending X): a descending run is fitted reversed and handed back in row order. */
function fitted(asc: (x: number[], y: number[]) => Piece, x: number[], y: number[]): Piece {
  if (x[0] <= x[x.length - 1]) return asc(x, y);
  const p = asc([...x].reverse(), [...y].reverse());
  const last = p.x.length - 1;
  return { x: p.x.reverse(), y: p.y.reverse(), knots: p.knots.map((k) => last - k).reverse() };
}

/** Uniform cubic B-spline over the rows as control points, each end point tripled (so it is the curve's end). */
function bsplinePiece(x: number[], y: number[]): Piece {
  const n = x.length;
  const q = (v: number[]) => [v[0], v[0], ...v, v[n - 1], v[n - 1]];
  const qx = q(x);
  const qy = q(y);
  const ox: number[] = [];
  const oy: number[] = [];
  const point = (i: number, t: number) => {
    const t2 = t * t;
    const t3 = t2 * t;
    const b0 = (1 - t) ** 3 / 6;
    const b1 = (3 * t3 - 6 * t2 + 4) / 6;
    const b2 = (-3 * t3 + 3 * t2 + 3 * t + 1) / 6;
    const b3 = t3 / 6;
    ox.push(b0 * qx[i] + b1 * qx[i + 1] + b2 * qx[i + 2] + b3 * qx[i + 3]);
    oy.push(b0 * qy[i] + b1 * qy[i + 1] + b2 * qy[i + 2] + b3 * qy[i + 3]);
  };
  const segs = qx.length - 3;
  for (let i = 0; i < segs; i++) for (let k = 0; k < SUBSTEPS; k++) point(i, k / SUBSTEPS);
  point(segs - 1, 1);
  return { x: ox, y: oy, knots: [] }; // the curve passes through no row but the ends: the markers stay on the rows
}

function pieceOf(kind: ConnectKind, x: number[], y: number[]): Piece {
  if (x.length < 3) return straight(x, y);
  if (kind === "monotone") return fitted(monotoneAscending, x, y);
  if (kind === "bspline") return bsplinePiece(x, y);
  return fitted(naturalAscending, x, y);
}

function join(pieces: Piece[]): Dense {
  let total = Math.max(0, pieces.length - 1);
  for (const p of pieces) total += p.x.length;
  const x = new Float64Array(total);
  const y = new Float64Array(total);
  const knots: number[] = [];
  let o = 0;
  pieces.forEach((p, r) => {
    if (r > 0) { x[o] = NaN; y[o] = NaN; o++; }
    for (const k of p.knots) knots.push(o + k);
    for (let i = 0; i < p.x.length; i++, o++) { x[o] = p.x[i]; y[o] = p.y[i]; }
  });
  return { x, y, knots };
}

/** Segments of `size` rows: the rows of each group (by row index) that are finite and next to each other. */
function segmentPieces(size: number, xs: readonly Cell[], ys: readonly Cell[], n: number): Piece[] {
  const out: Piece[] = [];
  let cur: Piece | null = null;
  for (let i = 0; i < n; i++) {
    if (!finite(xs[i]) || !finite(ys[i])) { cur = null; continue; }
    if (cur === null || i % size === 0) { cur = { x: [], y: [], knots: [] }; out.push(cur); }
    cur.knots.push(cur.x.length);
    cur.x.push(xs[i] as number);
    cur.y.push(ys[i] as number);
  }
  return out;
}

/** The curve of `kind` through the rows, or null when it cannot be drawn (`connectRefusal`). */
export function connectDense(kind: ConnectKind, xs: readonly Cell[], ys: readonly Cell[]): Dense | null {
  if (connectRefusal(kind, xs, ys) !== null) return null;
  const n = Math.min(xs.length, ys.length);
  if (kind === "segments2" || kind === "segments3") return join(segmentPieces(kind === "segments2" ? 2 : 3, xs, ys, n));
  return join(runsOf(xs, ys, n).map(([a, len]) => pieceOf(kind, xs.slice(a, a + len) as number[], ys.slice(a, a + len) as number[])));
}

const cache = new WeakMap<object, Map<string, { xs: object; dense: Dense | null }>>();

/** `connectDense`, remembered per data identity (the y array, checked against its x array and the kind): a redraw
 *  on every zoom or pan reuses the curve instead of refitting it. */
export function connectDenseCached(kind: ConnectKind, xs: readonly Cell[], ys: readonly Cell[]): Dense | null {
  let byKind = cache.get(ys);
  if (!byKind) cache.set(ys, (byKind = new Map()));
  const hit = byKind.get(kind);
  if (hit && hit.xs === xs) return hit.dense;
  const dense = connectDense(kind, xs, ys);
  byKind.set(kind, { xs, dense });
  return dense;
}
