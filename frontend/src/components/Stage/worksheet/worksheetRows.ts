import { applicableFilter } from "../../../lib/datafilter";
import { failingRows } from "../../../lib/filterEngine";
import { excludedSet } from "../../../lib/rowstate";
import type { ColumnFilter, Dataset } from "../../../lib/types";
import { textColumnRowCount, worksheetTextColumns } from "./textColumns";

export interface WorksheetRowRules {
  /** The bar's "view only" conditions (session state): the rows they drop leave the grid, and nothing else reads them. */
  view: ColumnFilter[];
  sort: { col: number; dir: 1 | -1 } | null;
}

/** The rows the view-only conditions keep (all rows when there are none). Depends only on
 * the data and the conditions, so callers can memoise on exactly those. */
export function visibleWorksheetRows(ds: Pick<Dataset, "data" | "pending" | "channelTypes">, view: readonly ColumnFilter[]): number[] {
  const { data, pending } = ds;
  const textRows = textColumnRowCount(worksheetTextColumns(data, pending));
  const rows = Math.max(data.time.length, textRows); // the grid can be longer than the numbers (a longer text column): those rows read as blank cells
  const all = Array.from({ length: rows }, (_, i) => i);
  // The same entries a saved filter would use (a range on a nominal column is not used there, so not here either), the same engine.
  const used = applicableFilter({ ...ds, id: "", name: "", filter: [...view] });
  if (!used.length) return all;
  const dropped = failingRows(used, data, rows);
  return dropped.size ? all.filter((row) => !dropped.has(row)) : all;
}

/** A total order over extracted sort keys (NaN = blank): blanks last in either
 * direction, so cmp(a, b) === -cmp(b, a) for every pair. The old comparator
 * answered 1 for blank-vs-blank both ways, which leaves the order up to the
 * engine's sort internals. */
export function compareSortKeys(a: number, b: number, dir: 1 | -1): number {
  const blankA = Number.isNaN(a);
  const blankB = Number.isNaN(b);
  if (blankA || blankB) return blankA === blankB ? 0 : blankA ? 1 : -1;
  return a < b ? -dir : a > b ? dir : 0;
}

/** `visible` in sort order. Each row's key is read from the row-major grid
 * ONCE into a typed array and an index array is sorted against it: the old
 * comparator re-read both keys per comparison (O(n log n) grid reads). Ties
 * keep row order in both directions. */
export function sortWorksheetRows(
  visible: number[],
  data: Dataset["data"],
  sort: WorksheetRowRules["sort"],
): number[] {
  if (!sort) return visible;
  const { col, dir } = sort;
  const keys = new Float64Array(visible.length);
  for (let i = 0; i < visible.length; i++) {
    const v = col < 0 ? data.time[visible[i]] : data.values[visible[i]]?.[col];
    keys[i] = v != null && Number.isFinite(v) ? v : Number.NaN; // ±Inf sorts as blank, as before
  }
  const idx = Uint32Array.from({ length: visible.length }, (_, i) => i);
  idx.sort((i, j) => compareSortKeys(keys[i], keys[j], dir) || i - j);
  return Array.from(idx, (i) => visible[i]);
}

/** `visible` minus the excluded rows (the stats/extract set). */
export function analysisWorksheetRows(visible: number[], excluded: ReadonlySet<number>): number[] {
  return excluded.size ? visible.filter((row) => !excluded.has(row)) : visible;
}

/** Rebuild the worksheet's filter/sort/exclusion view over a newly resolved
 * full Origin book. This must not reuse indices calculated from a sampled
 * preview: those indices describe preview positions, not source rows. */
export function resolveWorksheetRows(source: Dataset, rules: WorksheetRowRules) {
  const visible = visibleWorksheetRows(source, rules.view);
  // Built ONCE: rebuilding it per row was O(rows × excluded).
  const analysis = analysisWorksheetRows(visible, excludedSet(source));
  return { visible, analysis, ordered: sortWorksheetRows(visible, source.data, rules.sort) };
}

export { resolvedSourceRow } from "../../../lib/sourceRow"; // moved to lib/ (plan item 24 reads it too)
