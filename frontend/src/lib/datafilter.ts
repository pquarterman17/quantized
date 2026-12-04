// Local data filter (ORIGIN_GAP #53) — a non-destructive, serializable set of
// per-column predicates that narrows a dataset's ANALYSIS view without mutating
// its rows. It rides the same chokepoint as row exclusion (lib/rowstate
// .analysisData folds filter-failed rows in with manually-excluded ones), so
// every view that reads the analysis view (Tabulate, Distribution, …) honors the
// filter for free. Pure: filter + data in → the set of failing row indices out.

import { channelModelingType } from "./modeling";
import type { ColumnFilter, DataFilter, DataStruct, Dataset } from "./types";

// `Dataset.filterHide` is declared HERE (module augmentation) rather than in lib/types.ts, which sits at its size pin.
declare module "./types" {
  interface Dataset {
    /** "Hide filtered rows on the plot" (Data filter panel, item 55 C62): the plot and the figure export do not draw the
     *  rows the filter drops, not even greyed (`lib/rowstate.hiddenOnPlot`). Absent = today: they are greyed or hidden
     *  as the "excluded rows" preference says. Only the plot changes: analysis drops filtered rows either way. */
    filterHide?: boolean;
  }
}

/** Only predicates whose shape still matches the live column meaning are
 * eligible to affect analysis.  A type override or re-import can invalidate a
 * saved predicate; keeping it in the document makes the change reversible,
 * while making it inert prevents an invisible constraint from changing plots,
 * fits, exports, or statistics. */
export function applicableFilter(ds: Dataset): DataFilter {
  return (ds.filter || []).filter(
    (f) =>
      (f.col === -1 || f.col in ds.data.labels) &&
      f.kind === (f.col >= 0 && channelModelingType(ds, f.col) !== "continuous" ? "set" : "range"),
  );
}

/** Is a predicate actually constraining anything? An inactive one passes every
 *  row (so a half-configured card doesn't hide all data). */
export function isActive(f: ColumnFilter): boolean {
  if (f.kind === "range") return Number.isFinite(f.min) || Number.isFinite(f.max);
  return !!f.values?.length;
}

/** Does row value `v` pass a single (assumed-active) predicate? */
function passesOne(f: ColumnFilter, v: number): boolean {
  if (!Number.isFinite(v)) return false;
  if (f.kind === "range") {
    if (Number.isFinite(f.min) && v < (f.min as number)) return false;
    if (Number.isFinite(f.max) && v > (f.max as number)) return false;
    return true;
  }
  return f.values!.includes(v);
}

/** Does `row` pass ALL active predicates (AND across columns)? */
export function rowPasses(filter: DataFilter | undefined, data: DataStruct, row: number): boolean {
  for (const f of filter ?? []) {
    if (isActive(f) && !passesOne(f, f.col < 0 ? data.time[row] : data.values[row][f.col])) return false;
  }
  return true;
}

/** The set of original-row indices that FAIL the filter (to be pruned from the
 *  analysis view). Empty when the filter is absent or fully inactive — callers
 *  can then skip pruning entirely (identity fast-path in rowstate). */
export function filteredOutRows(filter: DataFilter | undefined, data: DataStruct): Set<number> {
  const out = new Set<number>();
  if (!filter?.length) return out;
  const n = data.time.length;
  for (let r = 0; r < n; r++) {
    if (!rowPasses(filter, data, r)) out.add(r);
  }
  return out;
}

export * from "./datafilterSanitize";
