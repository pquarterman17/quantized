// The subset range of every analysis (Curve Fit, Peaks, and the tools built on
// components/workshops/analysisselection/AnalysisRangeSection): the ONE refusal
// predicate every mode and every replay path calls (library fit, own equation,
// global, batch, by-level, a saved result's re-run, a pipeline step, a template,
// the peak finder). Pure: no store, no React. (Named `fitRange*` for Curve Fit,
// where it began; the names are kept so the two tools share one vocabulary.)
//
// A range is X values ({lo, hi}, ends included) or worksheet rows (a
// `RowRange`: 0-based positions, shown 1-based, ends included). Without one the
// whole data is fitted and nothing here applies. With one, a fit is refused
// (never widened to every row) when:
//   * an X range's From is not below its To;
//   * a row range's From is after its To, or its rows are not on the sheet;
//   * the points left hold fewer than the analysis needs (a model's free parameters,
//     or a finder's minimum).
// The first two are about the range alone (`fitRangeShapeRefusal`, callable
// before any row is read); the third needs the points the fit would use.

import { rowRangeLabel, rowRangeRefusal, type RowRange } from "./rowRange";

export interface XFitRange {
  lo: number;
  hi: number;
}

export interface FitRangeInput {
  range?: XFitRange | null;
  rowRange?: RowRange | null;
  /** Picked worksheet rows (0-based source rows). Not a window: `fitRangeSet` ignores them, `fitRangeRecord` keeps them. */
  rowIds?: readonly number[] | null;
}

/** Is any range set (the whole data otherwise)? */
export const fitRangeSet = (r: FitRangeInput | null | undefined): boolean => !!r && (!!r.range || !!r.rowRange);

const fmt = (v: number): string => String(Number(v.toPrecision(6)));

/** Why the range itself cannot be applied to a sheet of `sheetRows` rows, or null. */
export function fitRangeShapeRefusal(r: FitRangeInput | null | undefined, sheetRows: number, noun = "fit range"): string | null {
  if (!r) return null;
  if (r.range) {
    const { lo, hi } = r.range;
    if (!Number.isFinite(lo) || !Number.isFinite(hi)) return `The ${noun} needs two numbers (From and To).`;
    if (!(lo < hi)) return `The ${noun}'s From (${fmt(lo)}) must be below its To (${fmt(hi)}).`;
  }
  if (r.rowRange) {
    const { from, to } = r.rowRange;
    if (Number.isInteger(from) && Number.isInteger(to) && from > to && r.rowRange.was === undefined && r.rowRange.refused === undefined) {
      return `The ${noun}'s first row (${from + 1}) must not be after its last row (${to + 1}).`;
    }
    const why = rowRangeRefusal(r.rowRange, sheetRows);
    if (why) return why;
  }
  return null;
}

/** Why `points` (finite X/Y pairs the range leaves) cannot determine a model
 *  with `free` free parameters, or null. Only a SET range is checked: the
 *  whole data keeps whatever refusal it always had. */
export function fitRangePointsRefusal(r: FitRangeInput | null | undefined, points: number, free: number, noun = "fit range"): string | null {
  return fitRangeSet(r) ? tooFewPoints(points, free, noun) : null;
}

/** The point-count half on its own, for a replay that knows only that a subset was recorded. */
export function tooFewPoints(points: number, free: number, noun = "fit range", need: "parameters" | "points" = "parameters"): string | null {
  if (free <= 0 || points >= free) return null;
  const held = `The ${noun} holds ${points} point${points === 1 ? "" : "s"}`;
  return need === "points"
    ? `${held}, fewer than the ${free} the analysis needs.`
    : `${held}, fewer than the model's ${free} free parameter${free === 1 ? "" : "s"}.`;
}

/** The whole predicate: shape, then the point count. `points` omitted = shape only. */
export function fitRangeRefusal(
  r: FitRangeInput | null | undefined,
  sheetRows: number,
  counts?: { points: number; free: number; need?: "parameters" | "points" },
  noun = "fit range",
): string | null {
  return fitRangeShapeRefusal(r, sheetRows, noun) ?? (counts && fitRangeSet(r) ? tooFewPoints(counts.points, counts.free, noun, counts.need) : null);
}

/** "X 2.5 – 7", "rows 20 – 85", both joined by " · ", or null for the whole data. */
export function fitRangeText(r: FitRangeInput | null | undefined): string | null {
  if (!fitRangeSet(r)) return null;
  const parts: string[] = [];
  if (r!.rowRange) {
    const { from, to } = r!.rowRange;
    parts.push(from === to ? `row ${from + 1}` : `rows ${from + 1} – ${to + 1}`);
  }
  if (r!.range) parts.push(`X ${fmt(r!.range.lo)} – ${fmt(r!.range.hi)}`);
  return parts.join(" · ");
}

export { rowRangeLabel };

/** What a saved result records of the subset the user chose, or undefined for the whole data: the X span, the row window and
 *  the picked rows (a replay reads exactly those rows). */
export function fitRangeRecord(r: FitRangeInput | null | undefined): { x?: [number, number]; rows?: [number, number]; rowIds?: number[] } | undefined {
  const picked = r?.rowIds && r.rowIds.length > 0 ? [...r.rowIds].sort((a, b) => a - b) : null;
  if (!fitRangeSet(r) && !picked) return undefined; // a picks-only run is a subset, never "whole data"
  return {
    ...(picked ? { rowIds: picked } : {}),
    ...(r!.range ? { x: [r!.range.lo, r!.range.hi] as [number, number] } : {}),
    ...(r!.rowRange && r!.rowRange.was === undefined ? { rows: [r!.rowRange.from, r!.rowRange.to] as [number, number] } : {}),
  };
}
