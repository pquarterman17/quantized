// Persistent per-row exclusion — the shared "row state" contract (ORIGIN_GAP
// #50). Excluded rows stay VISIBLE in the worksheet (greyed) but drop from every
// analysis (descriptive stats, extract, and — via pruneExcluded — anything that
// consumes the dataset's analysis view). Stored on the Dataset as a sorted,
// de-duplicated number[] so it round-trips .dwk; helpers convert to/from a Set
// for O(1) membership.
//
// Architecture rule (#50): no view may derive row selection/exclusion outside
// this model. Read exclusion via excludedSet()/pruneExcluded(), never a local
// component mask.

import { applicableFilter, filteredOutRows } from "./datafilter";
import { sliceRowSidecars } from "./rowSidecars";
import type { DataStruct, Dataset } from "./types";

type HasExcluded = Pick<Dataset, "excludedRows"> | null | undefined;

/** Excluded original-row indices as an O(1)-membership Set. */
export function excludedSet(ds: HasExcluded): Set<number> {
  return new Set(ds?.excludedRows);
}

/** Is original row `row` excluded on `ds`? */
export function isRowExcluded(ds: HasExcluded, row: number): boolean {
  return !!ds?.excludedRows?.includes(row);
}

/** Toggle `row` in an exclusion list, returning a new sorted, de-duped array. */
export function toggleExcluded(current: readonly number[] | undefined, row: number): number[] {
  const set = new Set(current);
  if (set.has(row)) set.delete(row);
  else set.add(row);
  return [...set].sort((a, b) => a - b);
}

/** Union a selected-row set into an existing exclusion list ("Exclude
 *  selected" — #50 bulk action), sorted + de-duped. Shared by the legacy
 *  active-dataset selection and the per-worksheet-window one (GUI_INTERACTION
 *  #14) — same math, two callers in store/rowState.ts. */
export function mergeExcluded(current: readonly number[] | undefined, rows: readonly number[]): number[] {
  return [...new Set([...(current ?? []), ...rows])].sort((a, b) => a - b);
}

/** Exclude every row NOT in `rows` ("Keep only selected" — #50 bulk action),
 *  given `n` total rows. Returns undefined (no exclusion) when every row is
 *  kept. */
export function keepOnlyExcluded(rows: readonly number[], n: number): number[] | undefined {
  const keep = new Set(rows);
  const excluded: number[] = [];
  for (let r = 0; r < n; r++) if (!keep.has(r)) excluded.push(r);
  return excluded.length ? excluded : undefined;
}

/** Original-row indices that are NOT excluded, in order (the analysis subset). */
export function activeRowIndices(n: number, excluded: Iterable<number>): number[] {
  const ex = excluded instanceof Set ? excluded : new Set(excluded);
  const out: number[] = [];
  for (let i = 0; i < n; i++) if (!ex.has(i)) out.push(i);
  return out;
}

/** A DataStruct with excluded rows removed — the analysis view consumers use.
 *  Returns the input unchanged when nothing is excluded (identity fast-path). */
export function pruneExcluded(data: DataStruct, excluded: Iterable<number>): DataStruct {
  const ex = excluded instanceof Set ? excluded : new Set(excluded);
  if (!ex.size) return data;
  const keep = activeRowIndices(data.time.length, ex);
  return {
    ...data,
    // BUG-006: `metadata` is NOT wholly structural — its row-indexed sidecars
    // must follow the same rows, or the analysis view reads every text cell
    // against a different measurement than the one it belongs to.
    metadata: sliceRowSidecars(data.metadata, keep),
    time: keep.map((r) => data.time[r]),
    values: keep.map((r) => data.values[r]),
  };
}

/** `ds`'s exclusions inside rows `from..to`, re-based to that window's own
 *  positions (0 = row `from`): what a figure export of a row window holds
 *  (lib/figureRowRange.ts). `undefined` when none fall inside it. */
export function windowedExclusions(ds: Dataset, from: number, to: number): number[] | undefined {
  const rows = (ds.excludedRows ?? []).filter((r) => r >= from && r <= to).map((r) => r - from);
  return rows.length ? rows : undefined;
}

/** Cheap per-dataset identity fingerprint of every reference `droppedRows`
 *  reads — the exclusion list, the local filter, and the underlying data —
 *  for a caller that only needs to know "did this dataset's row-state (or
 *  its data) change since I last looked", e.g. a `useMemo`/render-gate key,
 *  without materializing the full dropped-row `Set` on every check. The
 *  store's immutable-update convention means any of these three actually
 *  changing always produces a new reference, so comparing this tuple by
 *  `===` per element never misses a real change. This is the one place
 *  allowed to read `ds.excludedRows` directly outside the row-state model
 *  (see architecture.test.ts's #50 guard) — callers get the identity, never
 *  the raw field. */
export function rowStateIdentity(ds: Dataset | null | undefined): readonly [unknown, unknown, unknown] {
  return [ds?.excludedRows, ds?.filter, ds?.data];
}

/** Every row dropped from analysis: manually-excluded (#50) ∪ filter-failed
 *  (#53). The single "what's out" set — the plot masks by it, analysisData
 *  prunes by it, and consumers realign fits by its complement. */
export function droppedRows(ds: Dataset | null | undefined): Set<number> {
  return ds
    ? new Set([...excludedSet(ds), ...filteredOutRows(applicableFilter(ds), ds.data)])
    : new Set();
}

/** Rows dropped by the local filter ONLY (#53) — distinct from manual
 *  exclusion. The Worksheet greys these separately (different tooltip: a
 *  filter-dropped row is still "in" the dataset, just narrowed out by a
 *  predicate the user set and can clear, unlike an exclusion). Sanctioned
 *  wrapper around lib/datafilter.filteredOutRows so callers never need to
 *  import it directly (the architecture guard only allowlists this file). */
export function filteredOutSet(ds: Dataset | null | undefined): Set<number> {
  if (!ds) return new Set();
  return filteredOutRows(applicableFilter(ds), ds.data);
}

/** The filter-dropped rows the PLOT does not draw at all, not even as a grey "(excluded)" companion: those of a dataset
 *  whose Data filter says "hide filtered rows on the plot" (`Dataset.filterHide`), else none (today: filtered rows are
 *  greyed or hidden like excluded ones, as the preference says). A subset of `droppedRows`; manual exclusions are never
 *  in it, and analysis reads `droppedRows` either way. */
export function hiddenOnPlot(ds: Dataset | null | undefined): Set<number> {
  return ds?.filterHide === true ? filteredOutSet(ds) : NO_ROWS;
}
const NO_ROWS = new Set<number>(); // one shared empty set (never written to): a plot with the tick off keeps a stable identity

/** `analysisData(ds)` and `analysisRowIds(ds)` together, from ONE
 *  `droppedRows` pass — the pairing a consumer that needs both (Stage/
 *  useStatStage's box/strip jitter) used to get by calling `analysisData`
 *  and `analysisRowIds` separately, each re-deriving the SAME exclusion ∪
 *  filter Set from scratch. `data` is `analysisData(ds)`'s exact result;
 *  `rowIds` is `analysisRowIds(ds)`'s (null exactly when nothing is
 *  dropped, i.e. the view IS the dataset). Both of those stay as thin
 *  wrappers over this so every caller — old or new — reads the one pass. */
export function analysisView(
  ds: Dataset | null | undefined,
): { data: DataStruct | null; rowIds: number[] | null } {
  if (!ds) return { data: null, rowIds: null };
  const drop = droppedRows(ds);
  if (drop.size === 0) return { data: ds.data, rowIds: null };
  return { data: pruneExcluded(ds.data, drop), rowIds: activeRowIndices(ds.data.time.length, drop) };
}

/** The dataset's analysis view: its DataStruct with both manually-excluded rows
 *  (#50) AND filter-failed rows (#53) pruned. Fit / stat / tabulate consumers
 *  read rows through this so exclusion AND the local filter are honored
 *  everywhere. Returns the SAME data reference when neither is active. */
export function analysisData(ds: Dataset | null | undefined): DataStruct | null {
  return analysisView(ds).data;
}

/** The ORIGINAL dataset row behind each row of `analysisData(ds)`, in order,
 *  or null when nothing is dropped (the analysis view IS the dataset, so the
 *  map is the identity). Lets a consumer that walks the analysis view report
 *  original rows — e.g. the box/strip points' jitter key, which must not move
 *  when an unrelated row is excluded or filtered out. */
export function analysisRowIds(ds: Dataset | null | undefined): number[] | null {
  return analysisView(ds).rowIds;
}

/** `data` after `liveDataset`'s row-drop state (manual exclusion + the local
 *  Data Filter) is applied, or `data` UNCHANGED when there is no live dataset
 *  bound (a frozen/document-only export). The one substitution every export
 *  path that builds a wire payload from a dataset's raw `data` must make so a
 *  screen-hidden row can never reach an export — shared by
 *  `lib/figureSpecFacets.ts`'s facet partition (FIGURE_AUTHORING_WORKFLOW_PLAN
 *  fix-round C2) and `lib/figureSpec.ts`'s flat series build (the same plan's
 *  long-open flat-path gap), so the two can never drift onto two different
 *  pruning paths. `data` need not be `liveDataset.data` verbatim — a caller
 *  may pass a request-local relabeled copy (`figureSpec.ts`'s `seriesLabels`
 *  overlay); only `droppedRows` reads `liveDataset` itself. */
export function pruneToLiveDataset(data: DataStruct, liveDataset: Dataset | null | undefined): DataStruct {
  return liveDataset ? pruneExcluded(data, droppedRows(liveDataset)) : data;
}

/** Expand a pruned-length array back to full row count: each value at its kept
 *  original-row index, null elsewhere. Realigns a fit computed on the analysis
 *  subset with the full-length plot x (which keeps excluded rows as gaps), so
 *  the overlay stays in register in "grey" mode. */
export function expandToFull(
  pruned: readonly (number | null)[],
  kept: readonly number[],
  n: number,
): (number | null)[] {
  const full: (number | null)[] = new Array(n).fill(null);
  for (let i = 0; i < kept.length && i < pruned.length; i++) full[kept[i]] = pruned[i];
  return full;
}

/** Normalize a candidate exclusion list to valid, in-range, sorted, unique
 *  integer indices for a dataset of `n` rows. Used on load (.dwk) and after a
 *  row-count change (cell edits never resize, but a re-import / extract can). */
export function sanitizeExcluded(candidate: unknown, n: number): number[] {
  if (!Array.isArray(candidate)) return [];
  const set = new Set<number>();
  for (const v of candidate) {
    if (typeof v === "number" && Number.isInteger(v) && v >= 0 && v < n) set.add(v);
  }
  return [...set].sort((a, b) => a - b);
}

/** B-38 (owner decision 2026-11-24): rows an Origin import proved masked in
 *  EVERY column holding a value there (`metadata.origin_excluded_rows`,
 *  opju_row_masks.py) become ordinary exclusions, merged into `current`:
 *  hidden from plots and fits, kept in the worksheet, un-excludable. Indices
 *  are the book's own rows, so only full data (never a lazy preview) is read. */
export function withOriginExclusions(data: DataStruct, current?: readonly number[]): number[] | undefined {
  const rows = sanitizeExcluded(data.metadata?.origin_excluded_rows, data.time.length);
  if (!rows.length) return current?.length ? [...current] : undefined;
  return mergeExcluded(current, rows);
}

/** `withOriginExclusions` as a new dataset's field patch (`{}` when none). */
export function originExclusionPatch(data: DataStruct): Pick<Dataset, "excludedRows"> {
  const rows = withOriginExclusions(data);
  return rows ? { excludedRows: rows } : {};
}
