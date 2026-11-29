// Whole-column signal functions of the worksheet formula language, the app
// twin of calc/column_formula_signal.py (which the exported script runs).
// Part of the LAZY formula chunk: lib/formulaRefs.ts appends `tryParseSignalCall`
// to its `tryParseCall` chain. The names are in lib/formulaStatNames.ts.
//
//   movmax(A, back, fwd)  movmin   window r-back .. r+fwd, TRUNCATED at the ends; a blank
//                                  cell in the window is skipped; a blank row stays blank
//                                  (the rule of movavg, lib/formulaStats.ts)
//   cummax(A)  cummin  cumprod     running value down to each row; a blank cell stays blank
//                                  and leaves the running value alone (as cumsum)
//   savgol(A, window, order[, mode])
//                                  Savitzky-Golay smoothing of a column with no blanks, rows
//                                  equally spaced. By default the ends repeat the first / last
//                                  value (Origin's "Repeat" boundary; scipy mode="nearest"). The
//                                  optional bare word is one of scipy's other modes: mirror,
//                                  constant (pads 0, or the plain number after it: `constant, -1.5`), wrap,
//                                  interp (polynomial fit of the edge window)
//
//   percfilt(A, window, p[, mode[, fill]])   percentile filter (scipy.ndimage.percentile_filter); fftlow(A, cutoff)
//   and fftband(A, low, high)                ideal FFT filters in cycles per row: see lib/formulaFilters.ts
//
//   lowess(A, frac, it)                      LOWESS of A against the sheet's x column (statsmodels' lowess, delta 0;
//                                            it = the robustifying passes, 3 is statsmodels' default): lib/formulaLowess.ts
//
// The first argument is a bare column (not an expression, not rng() or A[i:j]: a
// whole-column function has no row range to cut), the rest are plain unsigned
// numbers, checked when the formula is ENTERED. So the exported script, which
// reads the same shape, never computes a different column than the app did.

import { argumentError } from "./formulaArgError";
import type { ParserOps } from "./formulaRowFns";
import { fftBand, percentileFilter } from "./formulaFilters";
import { lowess } from "./formulaLowess";
import { modeWordsOf, SIGNAL_NAMES } from "./formulaStatNames";
import { movingWindow } from "./formulaStats";
import type { FormulaFn, Tok } from "./formulaTypes";

const finite = (v: number): boolean => Number.isFinite(v);
const isOp = (t: Tok | undefined, v: string): boolean => !!t && t.t === "op" && t.v === v;
const ARITY: Record<string, number> = { movmax: 2, movmin: 2, savgol: 2, cummax: 0, cummin: 0, cumprod: 0, percfilt: 2, fftlow: 1, fftband: 2, lowess: 2 };

function whole(fname: string, what: string, v: number, min = 0): number {
  if (!Number.isInteger(v) || v < min) throw argumentError(`${fname}(): ${what} must be a whole number, ${min} or more`);
  return v;
}

/** The running statistic down the column; a blank cell stays blank and does not reset the run. */
export function running(kind: "cummax" | "cummin" | "cumprod", y: readonly number[]): number[] {
  let state = kind === "cumprod" ? 1 : NaN;
  return y.map((v) => {
    if (!finite(v)) return NaN;
    if (kind === "cumprod") state *= v;
    else state = Number.isNaN(state) ? v : kind === "cummax" ? Math.max(state, v) : Math.min(state, v);
    return state;
  });
}

/** Weights of the centred least-squares polynomial fit (value at the middle row), in scaled offsets t = k / m. */
export function savgolWeights(window: number, order: number): number[] {
  const m = (window - 1) / 2;
  const n = order + 1;
  // Normal equations (V'V) a = e0 for V[k][j] = (k/m)^j, k = -m..m; the weight of row k is V[k] . a.
  const a: number[][] = Array.from({ length: n }, (_, i) => Array.from({ length: n }, (_, j) => {
    let s = 0;
    for (let k = -m; k <= m; k++) s += (k / m) ** (i + j);
    return s;
  }).concat([i === 0 ? 1 : 0]));
  for (let c = 0; c < n; c++) {
    let p = c;
    for (let r = c + 1; r < n; r++) if (Math.abs(a[r][c]) > Math.abs(a[p][c])) p = r;
    [a[c], a[p]] = [a[p], a[c]];
    for (let r = 0; r < n; r++) {
      if (r === c) continue;
      const f = a[r][c] / a[c][c];
      for (let j = c; j <= n; j++) a[r][j] -= f * a[c][j];
    }
  }
  const coef = a.map((row, i) => row[n] / row[i]);
  const out: number[] = [];
  for (let k = -m; k <= m; k++) out.push(coef.reduce((s, c, j) => s + c * (k / m) ** j, 0));
  return out;
}

/** Row index (or -1 for "pad with zero") that stands in for row `i` outside 0..n-1; window <= n keeps a single reflection enough. */
function padIndex(mode: string, i: number, n: number): number {
  if (i >= 0 && i < n) return i;
  if (mode === "mirror") return i < 0 ? -i : 2 * (n - 1) - i;
  if (mode === "wrap") return ((i % n) + n) % n;
  if (mode === "constant") return -1;
  return i < 0 ? 0 : n - 1; // nearest
}

/** Value of the least-squares polynomial of `order` through rows `lo .. lo + window - 1`, at row `at`. */
function edgeFit(y: readonly number[], lo: number, window: number, order: number, at: number): number {
  const m = (window - 1) / 2;
  const n = order + 1;
  const ts = Array.from({ length: window }, (_, k) => (k - m) / m);
  // Normal equations (V'V) c = V'y, V[k][j] = t_k^j (centred and scaled so high orders stay well conditioned).
  const a = Array.from({ length: n }, (_, i) => [...Array.from({ length: n }, (_, j) => ts.reduce((s, t) => s + t ** (i + j), 0)), ts.reduce((s, t, k) => s + t ** i * y[lo + k], 0)]);
  for (let c = 0; c < n; c++) {
    let p = c;
    for (let r = c + 1; r < n; r++) if (Math.abs(a[r][c]) > Math.abs(a[p][c])) p = r;
    [a[c], a[p]] = [a[p], a[c]];
    for (let r = 0; r < n; r++) {
      if (r === c) continue;
      const f = a[r][c] / a[c][c];
      for (let j = c; j <= n; j++) a[r][j] -= f * a[c][j];
    }
  }
  const t = (at - lo - m) / m;
  return a.reduce((s, row, j) => s + (row[n] / row[j]) * t ** j, 0);
}

/** Savitzky-Golay smoothing. `mode` is scipy's `savgol_filter` boundary mode (default: ends repeat the first / last value). */
export function savgol(y: readonly number[], window: number, order: number, mode = "nearest", cval = 0): number[] {
  const w = savgolWeights(window, order);
  const m = (window - 1) / 2;
  const n = y.length;
  const at = (i: number): number => {
    const k = padIndex(mode, i, n);
    return k < 0 ? cval : y[k];
  };
  return y.map((_, r) => {
    if (mode === "interp" && r < m) return edgeFit(y, 0, window, order, r);
    if (mode === "interp" && r >= n - m) return edgeFit(y, n - window, window, order, r);
    return w.reduce((s, wk, j) => s + wk * at(r + j - m), 0);
  });
}

const fillOnlyConstant = (fname: string): string => `${fname}(): a fill value goes only with the constant mode, e.g. constant, 1.5`;
const badFill = (fname: string): string => `${fname}(): the fill value after constant must be a plain number, e.g. -1.5`;
const badMode = (fname: string, v: string | number): string => `${fname}(): unknown boundary mode "${v}"; use ${modeWordsOf(fname).join(", ")} (a bare word)`;

function checkSavgol(window: number, order: number, y: readonly number[]): void {
  whole("savgol", "window", window, 3);
  whole("savgol", "order", order);
  if (window % 2 === 0) throw argumentError("savgol(): window must be odd");
  if (order >= window) throw argumentError("savgol(): order must be smaller than window");
  if (window > y.length) throw argumentError(`savgol(): window (${window}) is larger than the column (${y.length} rows)`);
  if (!y.every(finite)) throw new Error("savgol(): the column has blank cells; fill or remove them first");
}

function checkPercfilt(window: number, p: number, y: readonly number[]): void {
  whole("percfilt", "window", window, 1);
  if (window % 2 === 0) throw argumentError("percfilt(): window must be odd");
  if (window > y.length) throw argumentError(`percfilt(): window (${window}) is larger than the column (${y.length} rows)`);
  if (p > 100) throw argumentError("percfilt(): p must be from 0 to 100");
  if (!y.every(finite)) throw new Error("percfilt(): the column has blank cells; fill or remove them first");
}

function checkFft(fname: string, lo: number, hi: number, y: readonly number[]): void {
  const what = fname === "fftlow" ? "cutoff must be above 0 and at most 0.5 (cycles per row)" : "low and high must satisfy 0 <= low < high <= 0.5 (cycles per row)";
  if (!(fname === "fftlow" ? hi > 0 && hi <= 0.5 : lo >= 0 && lo < hi && hi <= 0.5)) throw argumentError(`${fname}(): ${what}`);
  if (y.length < 2) throw argumentError(`${fname}(): needs at least 2 rows`);
  if (!y.every(finite)) throw new Error(`${fname}(): the column has blank cells; fill or remove them first`);
}

function checkLowess(frac: number, it: number, y: readonly number[], x: readonly number[] | undefined): void {
  if (!(frac > 0 && frac <= 1)) throw argumentError("lowess(): frac must be above 0 and at most 1");
  whole("lowess", "it", it, 0);
  if (!x) throw argumentError("lowess(): the sheet has no x column");
  if (y.length < 3) throw argumentError("lowess(): needs at least 3 rows");
  if (!y.every(finite) || !x.every(finite)) throw new Error("lowess(): the column and x have blank cells; fill or remove them first");
}

/** `fname(` (name and paren eaten) as one of this family, or undefined. */
export function tryParseSignalCall(fname: string, ops: ParserOps, consts: Record<string, number>): FormulaFn | undefined {
  if (!SIGNAL_NAMES.has(fname)) return undefined;
  ops.nonLocal("aggregate"); // reads other rows: never incremental
  const t = ops.peek();
  if (t?.t !== "name" || t.v in consts || !(isOp(ops.peekAt(1), ",") || isOp(ops.peekAt(1), ")"))) throw new Error(`${fname}() expects a bare column name, e.g. ${fname}(A, …)`);
  ops.eat();
  ops.ref(t.v);
  const nums: number[] = [];
  for (let i = 0; i < ARITY[fname]; i++) {
    if (!isOp(ops.peek(), ",")) throw new Error(`${fname}() takes the column and ${ARITY[fname]} plain numbers`);
    ops.eat();
    const n = ops.eat();
    if (n.t !== "num") throw new Error(`${fname}() takes the column and ${ARITY[fname]} plain numbers`);
    nums.push(n.v);
  }
  let mode: string | undefined;
  let cval = 0;
  if (modeWordsOf(fname).length && isOp(ops.peek(), ",")) {
    ops.eat();
    const w = ops.eat();
    if (w.t !== "name" || !modeWordsOf(fname).includes(w.v)) throw new Error(badMode(fname, w.v));
    mode = w.v;
    if (isOp(ops.peek(), ",")) { // `constant, -1.5`: the fill value (scipy cval)
      if (mode !== "constant") throw new Error(fillOnlyConstant(fname));
      ops.eat();
      const neg = isOp(ops.peek(), "-");
      if (neg) ops.eat();
      const v = ops.eat();
      if (v.t !== "num") throw new Error(badFill(fname));
      cval = neg ? -v.v : v.v;
    }
  }
  if (!isOp(ops.peek(), ")")) throw new Error(ARITY[fname] ? `${fname}() takes the column and ${ARITY[fname]} plain numbers` : `${fname}() takes just a column`);
  ops.expectOp(")");
  const col = t.v;
  const memo = new WeakMap<readonly number[], number[]>();
  const compute = (y: readonly number[], x?: readonly number[]): number[] => {
    if (fname === "savgol") {
      checkSavgol(nums[0], nums[1], y);
      return savgol(y, nums[0], nums[1], mode, cval);
    }
    if (fname === "percfilt") {
      checkPercfilt(nums[0], nums[1], y);
      return percentileFilter(y, nums[0], nums[1], mode, cval);
    }
    if (fname === "lowess") {
      checkLowess(nums[0], nums[1], y, x);
      return lowess(x!, y, nums[0], nums[1]);
    }
    if (fname === "fftlow" || fname === "fftband") {
      const [lo, hi] = fname === "fftlow" ? [0, nums[0]] : nums;
      checkFft(fname, lo, hi, y);
      return fftBand(y, lo, hi);
    }
    if (fname === "movmax" || fname === "movmin") return movingWindow(fname === "movmax" ? "max" : "min", y, whole(fname, "back", nums[0]), whole(fname, "forward", nums[1]));
    return running(fname as "cummax" | "cummin" | "cumprod", y);
  };
  return (_c, ex) => {
    if (!ex) throw new Error(`${fname}() has no row context to evaluate against`);
    const y = ex.columns[col];
    if (!y) throw new Error(`unknown variable "${col}"`);
    let out = memo.get(y);
    if (!out) memo.set(y, (out = compute(y, ex.columns.x)));
    return out[ex.row] ?? NaN;
  };
}
