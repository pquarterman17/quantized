// Curve Fit's fit range: the ONE refusal predicate every fit mode and every
// replay path calls (library fit, own equation, global, batch, by-level, a saved
// fit's re-run, a pipeline step, a template). Pure: no store, no React.
//
// A range is X values ({lo, hi}, ends included) or worksheet rows (a
// `RowRange`: 0-based positions, shown 1-based, ends included). Without one the
// whole data is fitted and nothing here applies. With one, a fit is refused
// (never widened to every row) when:
//   * an X range's From is not below its To;
//   * a row range's From is after its To, or its rows are not on the sheet;
//   * the points left hold fewer than the model's free parameters.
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
}

/** Is any range set (the whole data otherwise)? */
export const fitRangeSet = (r: FitRangeInput | null | undefined): boolean => !!r && (!!r.range || !!r.rowRange);

const fmt = (v: number): string => String(Number(v.toPrecision(6)));

/** Why the range itself cannot be applied to a sheet of `sheetRows` rows, or null. */
export function fitRangeShapeRefusal(r: FitRangeInput | null | undefined, sheetRows: number): string | null {
  if (!r) return null;
  if (r.range) {
    const { lo, hi } = r.range;
    if (!Number.isFinite(lo) || !Number.isFinite(hi)) return "The fit range needs two numbers (From and To).";
    if (!(lo < hi)) return `The fit range's From (${fmt(lo)}) must be below its To (${fmt(hi)}).`;
  }
  if (r.rowRange) {
    const { from, to } = r.rowRange;
    if (Number.isInteger(from) && Number.isInteger(to) && from > to && r.rowRange.was === undefined && r.rowRange.refused === undefined) {
      return `The fit range's first row (${from + 1}) must not be after its last row (${to + 1}).`;
    }
    const why = rowRangeRefusal(r.rowRange, sheetRows);
    if (why) return why;
  }
  return null;
}

/** Why `points` (finite X/Y pairs the range leaves) cannot determine a model
 *  with `free` free parameters, or null. Only a SET range is checked: the
 *  whole data keeps whatever refusal it always had. */
export function fitRangePointsRefusal(r: FitRangeInput | null | undefined, points: number, free: number): string | null {
  return fitRangeSet(r) ? tooFewPoints(points, free) : null;
}

/** The point-count half on its own, for a replay that knows only that a subset was recorded. */
export function tooFewPoints(points: number, free: number): string | null {
  if (free <= 0 || points >= free) return null;
  return `The fit range holds ${points} point${points === 1 ? "" : "s"}, fewer than the model's ${free} free parameter${free === 1 ? "" : "s"}.`;
}

/** The whole predicate: shape, then the point count. `points` omitted = shape only. */
export function fitRangeRefusal(
  r: FitRangeInput | null | undefined,
  sheetRows: number,
  counts?: { points: number; free: number },
): string | null {
  return fitRangeShapeRefusal(r, sheetRows) ?? (counts ? fitRangePointsRefusal(r, counts.points, counts.free) : null);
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

/** What a saved fit records of the range the user chose (`FitSpec.fitRange`), or undefined for the whole data. */
export function fitRangeRecord(r: FitRangeInput | null | undefined): { x?: [number, number]; rows?: [number, number] } | undefined {
  if (!fitRangeSet(r)) return undefined;
  return {
    ...(r!.range ? { x: [r!.range.lo, r!.range.hi] as [number, number] } : {}),
    ...(r!.rowRange && r!.rowRange.was === undefined ? { rows: [r!.rowRange.from, r!.rowRange.to] as [number, number] } : {}),
  };
}
