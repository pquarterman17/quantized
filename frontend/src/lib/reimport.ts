// Pure helpers for MAIN_PLAN #10 (re-import a dataset from its source file —
// Origin's "Re-import Directly": a measurement re-runs, the instrument
// rewrites the same file, one click refreshes the dataset in place). Kept out
// of the store (`store/reimport.ts` is the thin orchestrator) so the book-
// matching and shape-change detection are unit-testable without a store
// instance, matching lib/dataset.ts's convention.

import { fetchBookData } from "./api";
import { needsFileOrder, needsRawDates } from "./bookFileOrder";
import { columnMetaList } from "./columnmeta";
import { ROW_INDEXED_SIDECARS } from "./rowSidecars";
import { isLazyBookEntry, isPrimaryBookMarker } from "./types";
import { freshSheet, sheetNameOf } from "./workbookSheets";
import type { BookSource, DataStruct, Dataset, LazyBookEntry, PrimaryBookMarker } from "./types";

/** The Origin book id `ds` was imported from (`metadata.origin_book`), or
 *  null for a non-Origin / single-book import — the same field the backend
 *  stamps every book with (`routes/parsers.py`'s `_origin_book_id`). */
export function datasetBookId(ds: Dataset): string | null {
  const raw = (ds.data.metadata as Record<string, unknown> | undefined)?.origin_book;
  return typeof raw === "string" && raw ? raw : null;
}

/** Find `bookId`'s entry in a freshly re-read file's `books[]`: a marker or a preview, or (F-590: a book whose
 *  channels the importer moved is sent loaded, never as a preview) an inline DataStruct, named by `origin_book`. */
export function findBook(
  fresh: DataStruct,
  bookId: string,
): PrimaryBookMarker | LazyBookEntry | DataStruct | undefined {
  return fresh.books?.find((b) =>
    isPrimaryBookMarker(b) || isLazyBookEntry(b) ? b.id === bookId : b.metadata?.["origin_book"] === bookId,
  );
}

/** The dataset-level DataStruct from a re-read. Spread-first so additive
 *  scientific fields such as `cat_levels`/`level_order` survive; only the
 *  import envelopes (Origin's four, a workbook's `sheets`) are removed because
 *  they are not part of one Dataset's own `.data` (BUG-005). */
function core(d: DataStruct, labels = d.labels, units = d.units, metadata = d.metadata): DataStruct {
  const out = { ...d, labels, units, metadata };
  delete out.books;
  delete out.book_source;
  delete out.sheets;
  delete out.figures;
  delete out.origin_fidelity;
  return out;
}

/** The ONE real DataStruct a re-import should install for `ds`: match its
 *  Origin book (if any) inside the freshly re-read `fresh` payload, fetching
 *  a lazy book's full data on demand; falls back to `fresh`'s own top-level
 *  data for a non-book / single-book file. Throws (never returns a wrong
 *  book's data) if `ds` WAS a specific book that no longer exists in the
 *  refreshed file, or the refreshed file lost its book-source reference. */
export async function resolveFreshData(ds: Dataset, fresh: DataStruct): Promise<DataStruct> {
  const bookId = datasetBookId(ds);
  if (bookId == null || !fresh.books?.length) {
    const flat = core(freshSheet(fresh, sheetNameOf(ds.data)) ?? fresh);
    const path = ds.source?.path; // a single-book project: F-590 below, through the file's path
    const fileOrder = needsFileOrder(ds.data, flat.metadata);
    const rawDates = needsRawDates(ds.data, flat.metadata); // F-781
    return bookId != null && path && (fileOrder || rawDates)
      ? fetchBookData({ kind: "path", path, bookId, rows: flat.time.length, cols: flat.labels.length, ...(fileOrder && { fileOrder }), ...(rawDates && { rawDates }) })
      : flat;
  }
  const book = findBook(fresh, bookId);
  if (!book) throw new Error(`book "${bookId}" no longer exists in the re-imported file`);
  // F-590: a dataset made before the channels stood in the sheet's order is read in the file's, so its
  // channel numbers (view, fits, formulas) still mean the same columns.
  const fileOrder = needsFileOrder(ds.data, book.metadata);
  const rawDates = needsRawDates(ds.data, book.metadata); // F-781: the dataset holds day numbers; so does its re-read
  const old = fileOrder || rawDates;
  const inline = !isPrimaryBookMarker(book) && !isLazyBookEntry(book);
  if (isPrimaryBookMarker(book) && !old) return core(fresh, book.labels, book.units, book.metadata);
  if (inline && !old) return core(book);
  if (!fresh.book_source) throw new Error("re-imported file is missing its book source reference");
  const [rows, cols] = inline ? [book.time.length, book.labels.length] : [book.rows, book.cols];
  const src: BookSource = { ...fresh.book_source, bookId, rows, cols, ...(fileOrder && { fileOrder }), ...(rawDates && { rawDates }) };
  return fetchBookData(src);
}

/** Does the fresh data's shape (rows or BASE columns, i.e. excluding
 *  `ds`'s own computed formula columns) differ from `ds`'s CURRENT data? If
 *  so, the ROW-indexed `excludedRows` is stale — indices into rows that no
 *  longer exist — and must clear rather than silently point at the wrong
 *  rows. (The COLUMN-indexed fields — filter/channelRoles/channelTypes/
 *  formulas/errorRoles — clear on the narrower `reimportColumnsChanged`
 *  alone; see that function's doc.) Mirrors the existing xTrim
 *  (`applyCorrections`'s `rowsChanged`) and `installBookData`'s
 *  preview->full-swap precedents. */
export function reimportShapeChanged(ds: Dataset, fresh: DataStruct): boolean {
  return fresh.time.length !== ds.data.time.length || reimportColumnsChanged(ds, fresh);
}

/** Are `a`'s first `upTo` rows, over its first `cols` columns, the same as `b`'s (NaN equals NaN)? */
export function rowsArePrefix(a: DataStruct, b: DataStruct, cols: number, upTo = a.time.length): boolean {
  if (b.time.length < upTo) return false;
  const same = (x: number | undefined, y: number | undefined): boolean => x === y || (x !== x && y !== y);
  for (let r = 0; r < upTo; r++) {
    if (!same(a.time[r], b.time[r])) return false;
    for (let c = 0; c < cols; c++) if (!same(a.values[r]?.[c], b.values[r]?.[c])) return false;
  }
  return true;
}

/** The base (file) columns of `ds`: its labels minus formula columns. */
export const reimportBaseCols = (ds: Dataset): number => Math.max(0, ds.data.labels.length - (ds.formulas?.length ?? 0));

const matchCache = new WeakMap<DataStruct, { base: DataStruct; same: boolean }>();

/** The user-editable `metadata` a header or text edit writes: the X column's name and unit, the
 *  categorical levels, and the row-indexed text sidecars. */
const EDITABLE_META = ["x_column_long", "x_column_name", "x_column_unit", ...ROW_INDEXED_SIDECARS];

/** `cat_levels` of the base columns only: a formula output (e.g. Recode) has levels of its own. */
const baseLevels = (d: DataStruct, cols: number): [string, string[]][] =>
  Object.entries(d.cat_levels ?? {}).filter(([k]) => Number(k) < cols).sort(([a], [b]) => Number(a) - Number(b));

/** `order` (a `level_order`, presentation only) kept on `data` for each channel whose levels it
 *  still permutes exactly; the rest dropped. How the live watch keeps a user's level order
 *  across a re-read, like the view -- never a reason to call the worksheet edited. */
export function withLevelOrder(data: DataStruct, order: DataStruct["level_order"]): DataStruct {
  const kept = Object.entries(order ?? {}).filter(([k, o]) => {
    const n = data.cat_levels?.[Number(k)]?.length;
    return n !== undefined && o.length === n && [...o].sort((a, b) => a - b).every((c, i) => c === i);
  });
  const { level_order: _drop, ...rest } = data;
  return kept.length ? { ...rest, level_order: Object.fromEntries(kept) } : rest;
}

const sameJson = (a: unknown, b: unknown): boolean => a === b || JSON.stringify(a) === JSON.stringify(b);

/** Does worksheet `ds` still hold exactly what the file gave it, `base` (the source watch's
 *  last install)? Decided on everything EXCEPT the formula columns, because other features
 *  rewrite `data` without being an edit: a fit()/fitval() refresh, sheet() and other formula
 *  columns, a background-subtraction recalc (with corrections the file's rows are `ds.raw`,
 *  which a recalc never writes -- and a corrected sheet refuses edits). Compared: the base
 *  columns' values, labels, units and categorical levels (a level rename is an edit; the level
 *  ORDER is presentation, carried over by `withLevelOrder`), and the user-editable metadata
 *  (EDITABLE_META), so a
 *  header, unit or text edit is an edit too. Identity first; the rest once per new data
 *  object (cached), not per poll. */
export function holdsFileRows(ds: Dataset, base: DataStruct): boolean {
  const own = ds.corrections && ds.raw ? ds.raw : ds.data;
  if (own === base) return true;
  const hit = matchCache.get(own);
  if (hit && hit.base === base) return hit.same;
  const same = own.time.length === base.time.length && untouchedPrefix(ds, base);
  matchCache.set(own, { base, same });
  return same;
}

/** Are `ds`'s file rows and headers an UNTOUCHED prefix of `file` (same headers, its first
 *  rows)? True for a worksheet that simply holds OLDER file data -- e.g. an undo past a step
 *  that added a formula column -- as opposed to one the user edited. */
export function untouchedPrefix(ds: Dataset, file: DataStruct): boolean {
  const own = ds.corrections && ds.raw ? ds.raw : ds.data;
  const cols = reimportBaseCols(ds);
  // Text sidecars hold one array per column, so an older prefix is compared row by row.
  const sidecarsPrefix = ROW_INDEXED_SIDECARS.every((k) => {
    const a = own.metadata?.[k] as Record<string, unknown[]> | undefined;
    const b = file.metadata?.[k] as Record<string, unknown[]> | undefined;
    if (!a || !b || typeof a !== "object" || typeof b !== "object") return sameJson(a, b);
    return sameJson(Object.keys(a).sort(), Object.keys(b).sort()) && Object.keys(a).every((c) => Array.isArray(a[c]) && Array.isArray(b[c]) && sameJson(a[c], b[c].slice(0, a[c].length)));
  });
  return (
    own.time.length <= file.time.length &&
    rowsArePrefix(own, file, cols) &&
    sameJson(own.labels.slice(0, cols), file.labels.slice(0, cols)) &&
    sameJson(own.units.slice(0, cols), file.units.slice(0, cols)) &&
    sameJson(baseLevels(own, cols), baseLevels(file, cols)) &&
    EDITABLE_META.filter((k) => !(ROW_INDEXED_SIDECARS as readonly string[]).includes(k)).every((k) => sameJson(own.metadata?.[k], file.metadata?.[k])) &&
    sidecarsPrefix
  );
}

/** Does `fresh` only ADD rows to what `ds` holds, row for row (so row-indexed state -- excluded
 *  rows, the view -- still points at the same rows)? True when the worksheet's own file rows
 *  (`ds.raw` when corrections are applied) are a prefix of `fresh`, or -- for a worksheet edited
 *  here -- when `base`, the rows the source watch last installed, is a prefix of `fresh` and the
 *  worksheet still has exactly as many rows (only cells were edited: rows inserted or deleted
 *  here would shift every index after them). `skipLast`: the last row may differ (a read after a
 *  long pause can take a writer's half-flushed line). Base columns only. */
export function reimportIsAppend(ds: Dataset, fresh: DataStruct, base?: DataStruct, skipLast = false): boolean {
  const own = ds.corrections && ds.raw ? ds.raw : ds.data;
  const cols = reimportBaseCols(ds);
  const upTo = (d: DataStruct): number => Math.max(0, d.time.length - (skipLast ? 1 : 0));
  if (fresh.time.length < own.time.length) return false;
  if (rowsArePrefix(own, fresh, cols, upTo(own))) return true;
  return !!base && base.time.length === own.time.length && rowsArePrefix(base, fresh, cols, upTo(base));
}

/** The COLUMN half of `reimportShapeChanged` alone. Every column-indexed
 *  field — filter/channelRoles/channelTypes/formulas/errorRoles — stays
 *  provably valid across a row-only reshape (column meaning is untouched),
 *  so `commitReimport` clears them, and disturbs a saved editable figure's
 *  channel bindings, only on this narrower condition — unlike the live
 *  view/window reset, which fires on any shape change because the user is
 *  actively looking at it.
 *
 *  SILENT_STATE_CORRUPTION_PLAN #5: a bare column-COUNT comparison passes a
 *  file whose column MEANING changed while the count did not (a re-
 *  designated Origin export, a reordered export) — every column-indexed
 *  field above then keeps describing columns that no longer match. The
 *  identity signal used here, in order:
 *   1. Column COUNT (unchanged from before) — still the fast rejection for
 *      the common grow/shrink case.
 *   2. Label SEQUENCE, positional: `ds.data`'s BASE labels (the same
 *      formula-column exclusion the count check already applied) compared
 *      index-by-index against `fresh.labels`. A reorder or a rename of any
 *      base column is "changed" — deliberately conservative: an honest
 *      "changed" (which only resets bindings, never deletes data — see
 *      `figureDocumentReimport.ts`'s module doc) beats a silent stale
 *      mapping. This is NOT fuzzy matching; a straight rename is a mismatch
 *      by design.
 *   3. Origin column DESIGNATION, positional, but ONLY when BOTH `ds.data`
 *      and `fresh` carry designation metadata (`columnMetaList` — the
 *      shared `origin_column_names` + `column_designations` alignment,
 *      lib/columnmeta.ts). A re-designation in Origin (same short names,
 *      same order, different X/Y/Y-error/... role) leaves the label
 *      sequence untouched, so it needs its own check. When only one side
 *      (or neither) carries designations, this step is skipped rather than
 *      treating "no data" as "mismatch" — the label check above is already
 *      the honest signal in that case. */
export function reimportColumnsChanged(ds: Dataset, fresh: DataStruct): boolean {
  const baseCols = Math.max(0, ds.data.labels.length - (ds.formulas?.length ?? 0));
  if (fresh.labels.length !== baseCols) return true;

  const baseLabels = ds.data.labels.slice(0, baseCols);
  for (let i = 0; i < baseCols; i++) {
    if (baseLabels[i] !== fresh.labels[i]) return true;
  }

  const baseMeta = columnMetaList(ds.data);
  const freshMeta = columnMetaList(fresh);
  if (baseMeta.length === 0 || freshMeta.length === 0) return false;
  for (let i = 0; i < baseCols; i++) {
    if (baseMeta[i]?.designation !== freshMeta[i]?.designation) return true;
  }
  return false;
}
