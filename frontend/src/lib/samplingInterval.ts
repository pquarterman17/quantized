// The sampling interval of a worksheet's X (audit rows C64 and W6; Origin's "Set Sampling Interval"). It is a property of the X column
// (`Dataset.columnProps[-1].interval`: first X, step, unit, name) from which the X VALUES are WRITTEN into the stored X column, so every
// reader and v0.46.0 read the true numbers; the property only remembers how they were made (the header, a later edit, rows inserted or
// deleted). Pure: no store.
//
// NESTED KEY `ColumnProps.interval` (on key -1): SAFE-DROP, classified against `git show v0.46.0:frontend/src/lib/columnProps.ts`: its
// sanitizeColumnProps reads comment, format, spec and tags and keeps the entry of key -1, so v0.46.0 opens the file with the X numbers
// as stored (they were written from the interval) and drops only the note of how they were made. It never draws another X than the
// file shows, so nothing is gated; `columnProps` itself is gated at v9 already.

import type { Dataset } from "./types";

export interface SamplingInterval {
  /** The first X (row 1). */
  x0: number;
  /** The step per row: finite, not zero. */
  dx: number;
  unit?: string;
  name?: string;
}

/** A persisted or typed interval as one, or undefined (not finite, a zero step, a text longer than 60 characters). Never repaired. */
export function cleanInterval(v: unknown): SamplingInterval | undefined {
  const { x0, dx, unit, name } = (v ?? {}) as Partial<SamplingInterval>;
  const text = (t: unknown): string | undefined => (typeof t === "string" && t.trim() !== "" && t.length <= 60 ? t.trim() : undefined);
  if (typeof x0 !== "number" || typeof dx !== "number" || !Number.isFinite(x0) || !Number.isFinite(dx) || dx === 0) return undefined;
  return { x0, dx, ...(text(unit) ? { unit: text(unit) } : {}), ...(text(name) ? { name: text(name) } : {}) };
}

/** The X values `interval` writes for `n` rows: `x0 + i * dx`, row `i` 0-based. */
export const intervalTimes = (n: number, iv: SamplingInterval): number[] => Array.from({ length: n }, (_v, i) => iv.x0 + i * iv.dx);

/** The interval stored on `ds`'s X column, or undefined. */
export const intervalOf = (ds: Pick<Dataset, "columnProps"> | null | undefined): SamplingInterval | undefined => ds?.columnProps?.[-1]?.interval;

/** Does the sheet have an X column of its own (an imported X, a named one) rather than only the row index? */
export const hasOwnX = (ds: Pick<Dataset, "data">): boolean => String(ds.data.metadata?.["x_column_name"] ?? "") !== "";

const same = (a: number, b: number): boolean => Math.abs(a - b) <= 1e-9 * Math.max(1, Math.abs(a), Math.abs(b));

/** Are the finite values of `time` an in-order part of `grid`? (Rows were only inserted, blank, or deleted; no X came from elsewhere.) */
function isPartOf(time: readonly number[], grid: readonly number[]): boolean {
  let k = 0;
  for (const t of time) {
    if (!Number.isFinite(t)) continue;
    while (k < grid.length && !same(grid[k], t)) k++;
    if (k++ >= grid.length) return false;
  }
  return true;
}

/** What happened to a sheet whose X was written from an interval over `rowsBefore` rows: `"kept"` (the X is still `x0 + i*dx`), `"rows"`
 *  (rows were inserted or deleted: the interval is written again over the new rows), `"sorted"` (the same X in another order: a sorted
 *  sheet has no sampling order, so the interval is dropped) or `"edited"` (the X holds other values, typed, pasted or read again from the
 *  file: dropped, never overwritten). */
export function intervalState(time: readonly number[], iv: SamplingInterval, rowsBefore: number): "kept" | "rows" | "sorted" | "edited" {
  const want = intervalTimes(time.length, iv);
  if (time.length === want.length && want.every((w, i) => same(time[i], w))) return "kept";
  if (time.length !== rowsBefore && isPartOf(time, intervalTimes(rowsBefore, iv))) return "rows";
  if (time.length !== want.length || time.some((t) => !Number.isFinite(t))) return "edited";
  const a = [...time].sort((p, q) => p - q);
  const b = [...want].sort((p, q) => p - q);
  return a.every((t, i) => same(t, b[i])) ? "sorted" : "edited";
}

/** The interval of a slice of rows whose X is an even progression (an Extract of rows from the middle: the first X moves to the first
 *  extracted row's), or undefined when the slice is not one (or has fewer than two rows). */
export function intervalOfSlice(time: readonly number[], like?: SamplingInterval): SamplingInterval | undefined {
  if (time.length < 2) return undefined;
  const dx = time[1] - time[0];
  const found = cleanInterval({ x0: time[0], dx, unit: like?.unit, name: like?.name });
  return found && time.every((t, i) => same(t, time[0] + i * dx)) ? found : undefined;
}

/** The header's note on the X column: " Δ0.25". */
export const intervalNote = (iv: SamplingInterval | undefined): string => (iv ? ` Δ${Number(iv.dx.toPrecision(6))}` : "");
