// Local data filter (ORIGIN_GAP #53) — a non-destructive, serializable set of
// per-column predicates that narrows a dataset's ANALYSIS view without mutating
// its rows. It rides the same chokepoint as row exclusion (lib/rowstate
// .analysisData folds filter-failed rows in with manually-excluded ones), so
// every view that reads the analysis view (Tabulate, Distribution, …) honors the
// filter for free. Pure: filter + data in → the set of failing row indices out.

import { slot } from "./filterEngineSlot"; // the condition engine registers here when its chunk loads (every path that can put a condition on a sheet imports it first)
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
  /** What a condition adds to a predicate (lib/filterEngine.ts, the condition engine): a test (`op` with a number `a`, a text or a list
   *  of texts), `off` (switched off, kept in the file) and `g` (its group: groups are OR-ed, the conditions of one group AND-ed). */
  interface ColumnFilter {
    op?: "lt" | "gt" | "ne" | "ge" | "le" | "eq" | "btw" | "empty" | "full" | "is" | "isnt" | "has" | "starts" | "in";
    a?: number;
    b?: number;
    text?: string;
    texts?: string[];
    /** A condition on a TEXT SIDECAR column (`metadata.text_columns`, e.g. a CSV "Group" of strings), which has no column number: it is
     *  named here, `col` is -1 and the test is a text one. Read by lib/filterEngine.ts against the sidecar cells; saved as a `cond` (v11). */
    tname?: string;
    off?: true;
    g?: number;
  }
}

/** The kind of predicate the Data filter window writes for column `col` (-1 = X) now: a level set for a nominal or ordinal column, else a range. */
export const kindFor = (ds: Dataset, col: number): "set" | "range" => (col >= 0 && channelModelingType(ds, col) !== "continuous" ? "set" : "range");

/** Only predicates whose shape still matches the live column meaning are
 * eligible to affect analysis.  A type override or re-import can invalidate a
 * saved predicate; keeping it in the document makes the change reversible,
 * while making it inert prevents an invisible constraint from changing plots,
 * fits, exports, or statistics. */
export function applicableFilter(ds: Dataset): DataFilter {
  return (ds.filter || []).filter(
    (f) =>
      (f.col === -1 || f.col in ds.data.labels) &&
      (f.kind === "cond" || f.kind === kindFor(ds, f.col)), // lib/filterEngine.ts's `entryIssue` says why an entry left out here is not used: the one rule
  );
}

/** Is a predicate actually constraining anything? An inactive one passes every
 *  row (so a half-configured card doesn't hide all data). */
export function isActive(f: ColumnFilter): boolean {
  if (f.kind === "range") return Number.isFinite(f.min) || Number.isFinite(f.max);
  return f.kind === "cond" || !!f.values?.length;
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
  if (filter.some((f) => f.kind === "cond" || f.off || f.g)) return slot.engine?.(filter, data) ?? new Set(data.time.keys()); // engine not loaded (no path does that): fail closed, never "drops nothing" // conditions, switched-off ones and OR groups
  const n = data.time.length;
  for (let r = 0; r < n; r++) {
    if (!rowPasses(filter, data, r)) out.add(r);
  }
  return out;
}

export * from "./datafilterSanitize";
