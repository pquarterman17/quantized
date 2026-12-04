// The one eager row-range helper: PlotView (lib/plotview.ts) reads a persisted range through it. Kept apart from
// lib/rowRange.ts so that module (the remap and the resolver) stays lazy.

import type { RowRange } from "./rowRange";
import type { CurveRows } from "./seriesStyleTypes";

/** A persisted or hand-built range as a `RowRange`, or undefined when it is not one (non-integer, negative, reversed, or
 *  a deleted-away range carrying `was`). Never clamped: an unreadable range is dropped, so the view draws every row
 *  rather than limiting to a guess. A NAMED LINK (`{ named: id }`, ROW_RANGE_CONTRACT 5.2) keeps only its id: the rows
 *  it covers are read from the named range, so a link with no readable cache is an empty window (no rows) until then. */
export const sanitizeRowRange = (value: unknown): RowRange | undefined => {
  const { from, to, was, named } = (value ?? {}) as RowRange;
  const link = typeof named === "string" && named ? { named } : {};
  return was === undefined && Number.isInteger(from) && Number.isInteger(to) && from >= 0 && to >= from ? { from, to, ...link } : link.named ? { from: 0, to: -1, ...link } : undefined;
};

/** A persisted per-curve rows record, or undefined when it is not one (a non-integer, a negative, `to` below `from`, `every` below 2
 *  or above 100000, no field at all). Never clamped or repaired: an unreadable record is dropped, so the curve draws every row. */
export const sanitizeCurveRows = (value: unknown): CurveRows | undefined => {
  const { from, to, every } = (value ?? {}) as CurveRows;
  const int = (v: unknown, min: number): boolean => v === undefined || (Number.isInteger(v) && (v as number) >= min);
  const ok = int(from, 0) && int(to, 0) && int(every, 2) && (every === undefined || every <= 1e5) && (from === undefined || to === undefined || to >= from);
  return ok && (from !== undefined || to !== undefined || every !== undefined) ? { ...(from !== undefined ? { from } : {}), ...(to !== undefined ? { to } : {}), ...(every !== undefined ? { every } : {}) } : undefined;
};
