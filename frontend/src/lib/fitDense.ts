// Smooth fit curves: a fitted model drawn from a dense grid instead of the polyline through the data rows.
//
// A fit overlay is a column aligned to the dataset's rows, so a model drawn on 40 points is a 40-vertex polygon
// (a peak is a few straight segments). The curve is the MODEL: it is evaluated again, once, on ~800 grid points
// across the fitted span (`FitOverlay.dense`), and the plot and the figure export draw that grid. Nothing else
// changes: the row-aligned column stays (cursor readout, legend, hit test, residuals, tables, "copy data"), and
// the grid is never saved: a reopened fit derives it again from its model.
//
// THE GRID. Evenly spaced AND log-spaced points (log only when the span is positive), plus the data rows' own X
// when there are few of them: smooth on a linear or a log axis without knowing which the plot will use, and exactly
// through the old values at the data rows. A fit over >= DENSE_MAX_ROWS rows is already finer than a pixel and keeps
// its rows.
//
// WHERE IT IS DRAWN. Only where the row-aligned curve is drawn: the grid is cut into the runs of consecutive finite
// rows (`denseRuns`), so a gap, a row window or a fit range still breaks or ends the curve as before. A row the user
// EXCLUDED (or the Data filter dropped) does not: the plot's convention is that a dropped row is `undefined`, not
// `null` (lib/plotMask.ts), and the curve is one model with one set of parameters, so it is drawn straight across. And only if the plot's copy of the columns is the one the grid was derived for up to an affine map
// (`denseAffine`: a decade offset, a curve's own offset / factor, a top-axis rescale); any other change (a per-series-X
// block, a waterfall, a thinned payload) draws the rows as before. Never a guess. Pure lib.

import type { DenseFit } from "./fitTypes";

type Col = readonly (number | null | undefined)[];
type Num = number | null;
const fin = (v: unknown): v is number => typeof v === "number" && Number.isFinite(v);

/** Grid size: half evenly spaced, half log-spaced. */
export const DENSE_POINTS = 800;
/** A fit over this many finite rows or more is not redrawn (the rows are denser than pixels). */
export const DENSE_MAX_ROWS = 1000;
/** The data rows' X join the grid when there are at most this many. */
const OWN_ROWS_IN_GRID = 400;
/** A curve in more runs than this (a gappy column) keeps its rows. */
const MAX_RUNS = 400;

/** The grid for the curve `rowY` over `rowX`, ascending, or null when it should keep its rows. */
export function denseGrid(rowX: Col, rowY: Col): number[] | null {
  let lo = Infinity, hi = -Infinity, rows = 0;
  const own: number[] = [];
  const n = Math.min(rowX.length, rowY.length);
  for (let i = 0; i < n; i++) {
    const x = rowX[i], y = rowY[i];
    if (!fin(x) || !fin(y)) continue;
    rows++;
    if (x < lo) lo = x;
    if (x > hi) hi = x;
    own.push(x);
  }
  if (rows < 2 || rows >= DENSE_MAX_ROWS || !(hi > lo)) return null;
  const half = DENSE_POINTS / 2;
  const grid: number[] = [];
  const logAxis = lo > 0;
  const lin = logAxis ? half : DENSE_POINTS;
  for (let k = 0; k <= lin; k++) grid.push(k === lin ? hi : lo + ((hi - lo) * k) / lin);
  if (logAxis) for (let k = 0; k <= half; k++) grid.push(k === half ? hi : lo * (hi / lo) ** (k / half));
  if (rows <= OWN_ROWS_IN_GRID) grid.push(...own);
  grid.sort((a, b) => a - b);
  return grid.filter((v, i) => i === 0 || v !== grid[i - 1]);
}

/** What a producer's evaluator returns for a grid: the curve, and one column per band / component entry. */
export interface DenseValues {
  y: Num[];
  edges?: Num[][];
}

/** The dense curve from the model's values `v` on `grid` (`denseGrid`), or null when they do not fit the grid. */
export function denseFrom(
  rowX: readonly Num[], rowY: readonly Num[], band: readonly { y: readonly Num[] }[] | undefined, grid: number[], v: DenseValues | null,
): DenseFit | null {
  if (!v || v.y.length !== grid.length) return null;
  const edges = band?.length ? band.map((e, k) => ({ y: v.edges?.[k] ?? [], rowY: e.y })) : undefined;
  if (edges && edges.some((e) => e.y.length !== grid.length)) return null;
  return { x: grid, y: v.y, rowX, rowY, ...(edges ? { edges } : {}) };
}

/** The dense curve of an overlay whose row-aligned curve is `rowY` (its band / component entries `band`) over `rowX`:
 *  `evaluate` is handed the grid and answers the model there. Null when the curve keeps its rows (see the module header),
 *  or `evaluate` could not answer. */
export async function buildDense(
  rowX: readonly Num[],
  rowY: readonly Num[],
  band: readonly { y: readonly Num[] }[] | undefined,
  evaluate: (grid: number[]) => Promise<DenseValues | null>,
): Promise<DenseFit | null> {
  const grid = denseGrid(rowX, rowY);
  return grid ? denseFrom(rowX, rowY, band, grid, await evaluate(grid).catch(() => null)) : null;
}

/** Does the grid reproduce the row-aligned curve? Every finite row's X is on the grid (rows join it up to OWN_ROWS_IN_GRID)
 *  and its value there equals the row's, to 1e-8 relative. For a curve restored from a SAVED figure: the grid is evaluated
 *  from the dataset's fit, which must be the very fit that drew the rows; one that is not (re-fitted since) or cannot be
 *  checked keeps its rows. */
export function denseMatchesRows(d: DenseFit): boolean {
  const n = Math.min(d.rowX.length, d.rowY.length);
  for (let i = 0; i < n; i++) {
    const x = d.rowX[i], y = d.rowY[i];
    if (!fin(x) || !fin(y)) continue;
    const k = lowerBound(d.x, x);
    const m = d.y[k];
    if (d.x[k] !== x || !fin(m) || Math.abs(m - y) > 1e-8 * Math.max(Math.abs(m), Math.abs(y), Number.MIN_VALUE)) return false;
  }
  return true;
}

/** Is the grid visibly NOT the row-aligned curve? Compares the rows whose X is on the grid, to 1e-6 of the rows' span.
 *  True for parameters that cannot rebuild their own fit (a polynomial in powers of an offset X). */
export function denseContradictsRows(d: DenseFit): boolean {
  let lo = Infinity, hi = -Infinity, worst = 0;
  const n = Math.min(d.rowX.length, d.rowY.length);
  for (let i = 0; i < n; i++) {
    const x = d.rowX[i], y = d.rowY[i];
    if (!fin(x) || !fin(y)) continue;
    lo = Math.min(lo, y);
    hi = Math.max(hi, y);
    const k = lowerBound(d.x, x);
    const m = d.y[k];
    if (d.x[k] === x && fin(m)) worst = Math.max(worst, Math.abs(m - y));
  }
  return worst > 1e-6 * (hi - lo || Math.abs(hi) || 1);
}

/** `[a, b]` with `final = a * orig + b` at every row both columns have a value, or null when the plot's column is not
 *  an affine copy of the one the grid was derived for. A row only `orig` has (the plot hid it) is no evidence. */
export function denseAffine(orig: Col, final: Col): [number, number] | null {
  const n = Math.min(orig.length, final.length);
  let pairs = 0, same = true;
  let lo = -1, hi = -1;
  for (let i = 0; i < n; i++) {
    const o = orig[i], f = final[i];
    if (!fin(f)) continue;
    if (!fin(o)) return null; // a value the curve never had
    pairs++;
    if (o !== f) same = false;
    if (lo < 0 || o < (orig[lo] as number)) lo = i;
    if (hi < 0 || o > (orig[hi] as number)) hi = i;
  }
  if (pairs === 0) return null;
  if (same) return [1, 0];
  const o0 = orig[lo] as number, o1 = orig[hi] as number;
  if (!(o1 > o0)) return null;
  const a = ((final[hi] as number) - (final[lo] as number)) / (o1 - o0);
  const b = (final[lo] as number) - a * o0;
  if (!(a !== 0 && Number.isFinite(a) && Number.isFinite(b))) return null;
  for (let i = 0; i < n; i++) {
    const o = orig[i], f = final[i];
    if (!fin(f) || !fin(o)) continue;
    const want = a * o + b;
    if (Math.abs(f - want) > 1e-9 * Math.max(Math.abs(f), Math.abs(want), Math.abs(b), Number.MIN_VALUE)) return null;
  }
  return [a, b];
}

/** First index in ascending `g` with `g[i] >= v`. */
function lowerBound(g: readonly number[], v: number): number {
  let a = 0, b = g.length;
  while (a < b) { const m = (a + b) >> 1; if (g[m]! < v) a = m + 1; else b = m; }
  return a;
}

/** The grid index ranges `[from, to)` that lie inside a run of consecutive rows with a finite X and Y in the plot's own
 *  columns `fx` / `fy`: where the row-aligned curve is drawn. A row whose Y is `undefined` (dropped: excluded or filtered,
 *  lib/plotMask.ts) neither breaks the run nor extends it; `null` or NaN is a gap. Null when the column is too gappy to bother. */
export function denseRuns(fx: Col, fy: Col, gx: readonly number[]): [number, number][] | null {
  const out: [number, number][] = [];
  const n = Math.min(fx.length, fy.length);
  let lo = Infinity, hi = -Infinity;
  const flush = () => {
    if (lo <= hi) {
      const from = lowerBound(gx, lo), to = lowerBound(gx, hi) + (gx[lowerBound(gx, hi)] === hi ? 1 : 0);
      if (to - from >= 2) out.push([from, to]);
    }
    lo = Infinity;
    hi = -Infinity;
  };
  for (let i = 0; i < n; i++) {
    const x = fx[i], y = fy[i];
    if (y === undefined) continue; // a dropped row: the curve goes on across it
    if (fin(x) && fin(y)) {
      if (x < lo) lo = x;
      if (x > hi) hi = x;
    } else flush();
  }
  flush();
  return out.length > MAX_RUNS ? null : out;
}

/** A dense curve as the plot or the export draws it: the plot's own coordinates, ascending X. */
export interface DenseCurve {
  x: number[];
  y: Num[];
  /** `[from, to)` ranges of `x` / `y` to draw, each one polyline. */
  runs: [number, number][];
}

/** One dense curve `y` (the model on `d.x`, derived for the row-aligned `origY`) in the coordinates of the plot's columns
 *  `fx` / `fy`, or null when those are not an affine copy (see the module header). `runs`: from the fit's own curve. */
export function placeDense(d: DenseFit, y: Col, origY: Col, fx: Col, fy: Col, runs?: [number, number][]): DenseCurve | null {
  const ax = denseAffine(d.rowX, fx), ay = denseAffine(origY, fy);
  if (!ax || !ay) return null;
  const k = ax[0] < 0 ? -1 : 1;
  const n = d.x.length;
  const idx = (i: number) => (k < 0 ? n - 1 - i : i);
  const x = Array.from({ length: n }, (_v, i) => ax[0] * d.x[idx(i)]! + ax[1]);
  const v = Array.from({ length: n }, (_v, i) => { const m = y[idx(i)]; return fin(m) ? ay[0] * m + ay[1] : null; });
  const r = runs ?? denseRuns(fx, fy, x);
  return r && r.length ? { x, y: v, runs: r } : null;
}

/** Every curve of the overlay (`edge` -1 = the fit, k = its band / component entry k) placed on the plot's columns, or null
 *  unless ALL of them are: a band is never drawn smooth around a curve that is not, or the other way round.
 *  `column(edge)` is the plot's column for that curve. */
export function placeDenseOverlay(d: DenseFit, edges: number, column: (edge: number) => Col, x: Col): Map<number, DenseCurve> | null {
  const out = new Map<number, DenseCurve>();
  const head = placeDense(d, d.y, d.rowY, x, column(-1));
  if (!head) return null;
  out.set(-1, head);
  for (let k = 0; k < edges; k++) {
    const e = d.edges?.[k];
    const c = e && placeDense(d, e.y, e.rowY, x, column(k), head.runs);
    if (!c) return null;
    out.set(k, c);
  }
  return out;
}
