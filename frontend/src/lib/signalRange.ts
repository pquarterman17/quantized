// The subset range of the signal transforms (owner decisions 1-7, 2026-11-29; docs/analysis_range_contract.md).
// Smoothing, derivatives, normalisation, filters, FFT, the spectrogram, Resample and Reduce XY all read ONE subset of
// the worksheet's analysis view: exclusions stay excluded, then the range's X span, rows and picked rows apply. Pure:
// no store, no React. Lazy: only the signal tools and the transform runner import it.
//
// WHAT THE RANGE DOES TO THE OUTPUT
//   * a transform that KEEPS the rows (smoothing, derivative, integral, detrend, normalisation, the median / despike /
//     LOWESS / Hilbert filters ...) computes on the subset and writes the result on the subset's rows; every other
//     row is BLANK (NaN), placed by position in the analysis view (`placeOnSourceRows`, lib/rangeColumnWrite). The
//     output worksheet has the analysis view's rows, as it always has.
//   * a transform that makes a NEW axis (FFT, the spectrogram, correlation, inverse FFT, Reduce XY) or a new grid
//     (Resample) takes the subset as its whole input, so an FFT of a subset IS the subset's spectrum (numpy.fft on
//     exactly those rows) and a resample's grid is bounded by the subset (see `resampleBounds`).
// A range set always reads the analysis view, whatever "Use excluded/filtered rows" says (fail closed).

import type { AnalysisSelectionItem } from "./analysisSelection";
import { fitRangeRecord, fitRangeRefusal, fitRangeSet } from "./analysisRangeRule";
import { ROWS_MOVED_REASON, recordedRowsMoved } from "./recordedRangeShift";
import { sliceDataStruct } from "./datasetsplit";
import { analysisSubsetRows, placeOnSourceRows } from "./rangeColumnWrite";
import { wholeColumnsRefusal } from "./measuredRows";
import { analysisView } from "./rowstate";
import type { DataStruct, Dataset } from "./types";

/** What a saved transform records of its subset: X span, worksheet rows (0-based, ends included) and picked rows. */
export interface SignalRange {
  x?: [number, number];
  rows?: [number, number];
  /** Picked worksheet rows (0-based, ascending); the subset is these rows within the other bounds. */
  rowIds?: number[];
}

type Picked = Pick<AnalysisSelectionItem, "rowIds" | "range" | "rowRange">;

/** The range a tool's selection item holds (undefined = the whole data). */
export function signalRangeOf(item: Picked | null | undefined): SignalRange | undefined {
  if (!item) return undefined;
  const record = fitRangeRecord(item);
  const rowIds = item.rowIds && item.rowIds.length > 0 ? [...item.rowIds].sort((a, b) => a - b) : undefined;
  return record || rowIds ? { ...record, ...(rowIds ? { rowIds } : {}) } : undefined;
}

/** The same range as a selection item's fields (what the shared predicate and `analysisSubsetRows` read). */
export function rangeAsItem(range: SignalRange | undefined): Pick<AnalysisSelectionItem, "rowIds" | "range" | "rowRange" | "xKey"> {
  return {
    rowIds: range?.rowIds ?? null,
    range: range?.x ? { lo: range.x[0], hi: range.x[1], source: "typed" } : null,
    rowRange: range?.rows ? { from: range.rows[0], to: range.rows[1] } : null,
    xKey: null,
  };
}

export const signalRangeSet = (range: SignalRange | undefined): boolean => range !== undefined && (fitRangeSet(rangeAsItem(range)) || !!range.rowIds);

const pair = (v: unknown): v is [number, number] => Array.isArray(v) && v.length === 2 && v.every((n) => typeof n === "number" && Number.isFinite(n));

/** Validate a recorded range (a `.dwk`, a template or a script is user-editable JSON): the range, or
 *  undefined when none is recorded. A malformed one THROWS rather than widening to the whole data. */
export function signalRangeParse(raw: unknown, where = "signal range"): SignalRange | undefined {
  if (raw === undefined || raw === null) return undefined;
  const bad = (why: string): never => { throw new Error(`The recorded ${where} is not valid: ${why}.`); };
  if (typeof raw !== "object" || Array.isArray(raw)) return bad("it is not an object");
  const r = raw as Record<string, unknown>;
  const out: SignalRange = {};
  if (r.x !== undefined) { if (!pair(r.x) || !(r.x[0] < r.x[1])) bad("X needs two numbers, From below To"); out.x = r.x as [number, number]; }
  if (r.rows !== undefined) {
    // `rows: [-1, -1]` is the marker a row delete leaves when every recorded row is gone (recordedRangeShift): kept, so a
    // reload does not drop the recipe, and refused at the run (`rangedInput`) rather than read as another window.
    if (!recordedRowsMoved(r) && (!pair(r.rows) || !r.rows.every(Number.isInteger) || r.rows[0] < 0 || r.rows[0] > r.rows[1])) bad("rows need two whole row numbers, first not after last");
    out.rows = r.rows as [number, number];
  }
  if (r.rowIds !== undefined) {
    if (!Array.isArray(r.rowIds) || !r.rowIds.length || !r.rowIds.every((n) => Number.isInteger(n) && n >= 0)) bad("picked rows must be whole row numbers");
    out.rowIds = [...(r.rowIds as number[])].sort((a, b) => a - b);
  }
  const unknown = Object.keys(r).filter((k) => k !== "x" && k !== "rows" && k !== "rowIds");
  if (unknown.length) bad(`unknown key ${unknown[0]}`);
  return out.x || out.rows || out.rowIds ? out : undefined;
}

/** The ONE refusal predicate: shape, rows on the sheet and enough points. `need` is the transform's own minimum. */
export function signalRangeRefusal(range: SignalRange | undefined, sheetRows: number, points: number, need: number, noun: string): string | null {
  if (!signalRangeSet(range)) return null;
  // A picked row that is not on the sheet (rows deleted or a different sheet) is refused, never dropped from the subset.
  const off = range?.rowIds?.find((row) => row >= sheetRows);
  if (off !== undefined) return `The ${noun} picks row ${off + 1}, which is not on this worksheet (${sheetRows.toLocaleString()} rows).`;
  return fitRangeRefusal(rangeAsItem(range), sheetRows, { points, free: need, need: "points" }, noun);
}

/** A subset ready to compute on. */
export interface RangedInput {
  /** What the transform reads: the subset, or `base` itself when no range is set. */
  input: DataStruct;
  /** The analysis view the subset was taken from (the rows a row-keeping output is written on). */
  base: DataStruct;
  /** The subset's rows as positions in `base`, ascending; null when no range is set. */
  positions: number[] | null;
}

/** The analysis view of `source` read through `range`. Throws the refusal (never the whole data) when the range
 *  cannot be applied or leaves fewer than `need` points. */
export function rangedInput(source: Dataset, range: SignalRange | undefined, need: number, noun = "signal range", channels?: readonly number[]): RangedInput {
  const filled = wholeColumnsRefusal(source.data, channels); // a SIMS element's filled rows are not measurements (lib/measuredRows)
  if (filled) throw new Error(filled);
  const view = analysisView(source);
  const base = view.data ?? source.data;
  if (recordedRowsMoved(range)) throw new Error(`The ${noun} cannot be applied: ${ROWS_MOVED_REASON}.`);
  if (!signalRangeSet(range)) return { input: base, base, positions: null };
  const item = rangeAsItem(range);
  const rows = analysisSubsetRows(source, item);
  const refusal = signalRangeRefusal(range, source.data.time.length, rows.length, need, noun);
  if (refusal) throw new Error(refusal);
  const kept = new Set(rows);
  const ids = view.rowIds;
  const positions: number[] = [];
  for (let i = 0; i < base.time.length; i++) if (kept.has(ids ? ids[i] : i)) positions.push(i);
  return { input: sliceDataStruct(base, positions), base, positions };
}

/** `rangedInput` for one worksheet of a TWO-source recipe: a refusal names the sheet it is about ("Second worksheet "ref":
 *  rows 9 - 40 are not on this sheet"), because row numbers mean different points on each. */
export function rangedInputOf(label: string, source: Dataset, range: SignalRange | undefined, need: number, noun = "row window"): RangedInput {
  try {
    return rangedInput(source, range, need, noun);
  } catch (e) {
    throw new Error(`${label} "${source.name}": ${e instanceof Error ? e.message : String(e)}`);
  }
}

/** A row-keeping transform's output (one row per subset row) written onto the analysis view's rows, blank (NaN)
 *  everywhere else. Throws when the transform did not return one row per subset row. With no range it is returned as is. */
export function blankOutside(ranged: RangedInput, out: DataStruct): DataStruct {
  const { base, positions } = ranged;
  if (!positions) return out;
  if (out.time.length !== positions.length) {
    throw new Error(`The transform returned ${out.time.length} rows for the ${positions.length} rows in the range.`);
  }
  const width = out.labels.length;
  const columns = Array.from({ length: width }, (_, c) => placeOnSourceRows(base.time.length, positions, out.values.map((row) => row[c])));
  const text = base.metadata?.text_columns;
  return {
    ...out,
    time: base.time,
    values: base.time.map((_t, row) => columns.map((column) => column[row])),
    metadata: text === undefined ? out.metadata : { ...out.metadata, text_columns: text },
  };
}

/** Whether a row-keeping output sits on the same X as the subset it came from (the guard before `blankOutside`). */
export function sameRows(subset: DataStruct, out: DataStruct): boolean {
  return out.time.length === subset.time.length && out.time.every((t, i) => Math.abs(t - subset.time[i]) <= 1e-9 * Math.max(1, Math.abs(t)));
}

/** The fewest points each correction operation reads: a smoothing window, a polynomial plus one, a difference. */
export function correctionNeed(operation: string, smoothHalfWindow = 5, detrendOrder = 1): number {
  switch (operation) {
    case "Smooth": return 2 * smoothHalfWindow + 1;
    case "Detrend": return detrendOrder + 2;
    case "Second derivative": return 3;
    default: return 2;
  }
}

/** Sigop methods that keep the rows (one output row per input row, same X); the rest make a new axis or fewer rows. */
export const ROW_KEEPING_SIGOP: ReadonlySet<string> = new Set([
  "median", "despike", "lowess", "convolve", "deconvolve", "hilbert", "unwrap", "percentile", "binomial", "wavelet-smooth", "wavelet-denoise",
]);

/** The fewest points a spectral or sigop operation reads. */
export const SPECTRAL_NEED = 4;

/** Resample under a range: the grid is bounded by the subset (the input) AND by the range's own bounds (the output).
 *  `lo` / `hi` are the inclusive X bounds the grid must lie in (the subset's finite X extent, narrowed by an X span). */
export function resampleBounds(range: SignalRange | undefined, subsetX: readonly number[]): { lo: number; hi: number } | null {
  if (!signalRangeSet(range)) return null;
  let lo = Infinity;
  let hi = -Infinity;
  for (const x of subsetX) if (Number.isFinite(x)) { if (x < lo) lo = x; if (x > hi) hi = x; }
  if (range?.x) { lo = Math.max(lo, range.x[0]); hi = Math.min(hi, range.x[1]); }
  return lo <= hi ? { lo, hi } : null;
}
