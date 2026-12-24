// Local data filter (#53) — state hook. Builds a per-column control descriptor
// for the active dataset (range for continuous columns, a level checklist for
// categorical ones) and writes edits straight to the dataset's `filter` via the
// store. Because analysisData folds filter-failed rows into the analysis view,
// every downstream consumer (Tabulate, Distribution, …) honors the filter with
// no extra wiring. The filter never mutates the dataset's rows.

import { useMemo } from "react";

import { resolveCategoryLabels } from "../../../lib/barlayout";
import { categoryLevels } from "../../../lib/categorical";
import { applicableFilter, filteredOutRows, isActive } from "../../../lib/datafilter";
import { addEntry, removeEntry, replaceEntry, toggleEntry } from "../../../lib/filterEdit";
import "../../../lib/filterEngine"; // registers the condition engine with the plot path: the filter may hold the bar's conditions
import { channelModelingType, isCategorical } from "../../../lib/modeling";
import type { ColumnFilter, DataFilter, Dataset } from "../../../lib/types";
import { useActiveDataset, useApp } from "../../../store/useApp";

export interface FilterColumn {
  index: number;
  label: string;
  kind: "range" | "set";
  /** Distinct sorted levels (set columns only). */
  levels: number[];
  /** Display labels aligned 1:1 with `levels`. Categorical channels use
   *  their imported level table; legacy numeric categories fall back to the
   *  same metadata/numeric resolver used by plots and Tabulate. */
  levelLabels: string[];
  /** Current predicate for this column (undefined = no constraint), masked
   *  to `undefined` when a stored predicate's own `kind` no longer matches
   *  this column's live classification (BUG-003) — a stale entry from
   *  before a `setChannelType` override or a `cat_levels` change, which
   *  neither control below can render. Editing the column commits a fresh,
   *  correctly-kinded predicate and replaces it either way. */
  current?: ColumnFilter;
  /** The column's own finite value range (range columns only) — the domain
   *  a RangeSlider clamps into. Ignores the current filter (it's the full
   *  data's range, not the kept subset's). */
  dataMin?: number;
  dataMax?: number;
}

export interface DataFilterState {
  hasData: boolean;
  /** The sheet and ALL entries of its saved filter (the window's ranges and checklists, and the conditions of the worksheet's bar):
   *  one filter, shown as chips and switched off or removed here as in the bar. */
  sheet: Dataset | null;
  entries: DataFilter;
  toggleEntry: (i: number) => void;
  removeEntry: (i: number) => void;
  columns: FilterColumn[];
  kept: number;
  total: number;
  active: boolean;
  /** Stored predicates that are currently inert because their column changed
   *  between continuous and categorical. */
  mismatched: number;
  setRange: (col: number, min: number | undefined, max: number | undefined) => void;
  toggleLevel: (col: number, value: number) => void;
  /** Put `entry` in the place of the named TEXT column's condition (`DataFilterTextColumns`), add it, or (null) take it out. */
  setTextEntry: (name: string, entry: ColumnFilter | null) => void;
  clear: () => void;
  /** "Hide filtered rows on the plot": the plot and the figure export do not draw the rows the filter drops (not even
   *  greyed). Off = as before. Only meaningful while a predicate is active. */
  hideOnPlot: boolean;
  setHideOnPlot: (on: boolean) => void;
}

// R9 code-review F3: a single stable empty-array identity for the common
// "no filter yet" case, so `filter` below doesn't mint a brand-new `[]` on
// every render (which would defeat the `columns` memo's `[active, filter]`
// dep for every unfiltered dataset — the overwhelmingly common case).
const NO_FILTER: DataFilter = [];

// Group O-1: was its own copy of "distinct finite values, ascending". Group
// O-2b: "ascending" stopped being the whole story — a channel can now carry
// a user-chosen `level_order` (JMP_GAP J1), and the axis those levels are
// drawn on honours it (`lib/categorical.ts`'s `categoryLevels`). The
// checkbox list a user picks levels from must show the SAME order, so both
// come from the one order-aware accessor rather than the plain-ascending one.

/** [min, max] of the finite values in `col`, or null if none are finite. */
const dataRange = (col: number[]): [number, number] | null => {
  let min = Infinity;
  let max = -Infinity;
  for (const v of col) {
    if (!Number.isFinite(v)) continue;
    if (v < min) min = v;
    if (v > max) max = v;
  }
  return min <= max ? [min, max] : null;
};

export function useDataFilter(): DataFilterState {
  const active = useActiveDataset();
  const setDatasetFilter = useApp((s) => s.setDatasetFilter);
  const clearDatasetFilter = useApp((s) => s.clearDatasetFilter);
  const recordHistory = useApp((s) => s.recordHistory);

  const filter = active?.filter ?? NO_FILTER;
  // The window's own entry of a column: its range or its level set (a condition of the bar on the same column is not its to edit).
  const entryIndex = (col: number) => filter.findIndex((f) => f.col === col && f.kind !== "cond");
  const currentOf = (col: number) => filter[entryIndex(col)];

  const columns = useMemo<FilterColumn[]>(() => {
    if (!active) return [];
    const xName = String(active.data.metadata?.["x_column_name"] ?? "x");
    const xRange = dataRange(active.data.time);
    const xStored = currentOf(-1);
    const cols: FilterColumn[] = [
      {
        index: -1,
        label: xName,
        kind: "range",
        levels: [],
        levelLabels: [],
        // Masked on the SAME rule as the real columns below. Review round: this
        // was left unmasked, so `FilterColumn.current`'s documented invariant
        // ("never a predicate of a different kind than `kind`") simply did not
        // hold for the x pseudo-column — and `sanitizeFilter` will happily
        // accept a `{col: -1, kind: "set"}` entry out of a hand-edited `.dwk`,
        // which would then reach a consumer as a foreign shape. The x axis is
        // always a range, so anything else here is exactly that stale case.
        current: xStored?.kind === "range" ? xStored : undefined,
        dataMin: xRange?.[0],
        dataMax: xRange?.[1],
      },
    ];
    for (let i = 0; i < active.data.labels.length; i++) {
      const cat = isCategorical(channelModelingType(active, i));
      const colVals = active.data.values.map((r) => r[i]);
      const levels = cat ? categoryLevels(active.data, i) : [];
      const range = cat ? null : dataRange(colVals);
      const expectedKind = cat ? "set" : "range";
      const stored = currentOf(i);
      cols.push({
        index: i,
        label: active.data.labels[i],
        kind: expectedKind,
        levels,
        levelLabels: cat ? resolveCategoryLabels(active.data, i, levels) : [],
        // A stored predicate written under the column's PRIOR classification
        // (a "set" level filter left from before a `setChannelType` override,
        // or an import that changed whether the column carries `cat_levels`)
        // is a shape neither control can render. Masking it here makes
        // `FilterColumn.current` actually honour the invariant its type
        // documents: never a predicate of a different kind than `kind`.
        //
        // BE PRECISE ABOUT WHAT THIS DOES AND DOES NOT CHANGE (review round —
        // the first version of this comment overstated it). It changes NO
        // rendered output today: `DataFilterPanel` already coped, because the
        // range slider reads `c.current?.min ?? c.dataMin` (a "set" predicate
        // has no `.min`, so it already fell back) and the level list already
        // gates on `c.current?.kind === "set"`. The user-visible oddity —
        // rows filtered out while the controls look unconstrained — is
        // UNCHANGED by this, and is the part BUG-003 tracks. What this buys
        // is that a FUTURE consumer of `current` cannot be handed a foreign
        // shape and quietly misread it, which is exactly how the panel's two
        // independent fallbacks would have been easy to get wrong.
        //
        // The entry is never auto-deleted: reverting the override brings it
        // back as it was, and `filter.some(isActive)` still sees the raw entry
        // so the panel's "Clear" affordance remains available. The row
        // filtering itself (`kept`/`total`, and every other consumer via
        // `lib/datafilter.ts`) still applies the predicate by its stored kind
        // — the open question in BUG-003.
        current: stored?.kind === expectedKind ? stored : undefined,
        dataMin: range?.[0],
        dataMax: range?.[1],
      });
    }
    return cols;
    // `currentOf` deliberately excluded (R9): it's a plain closure over
    // `filter` (already a dep) redefined fresh every render, so whenever
    // this memo DOES recompute it always uses the CURRENT render's
    // `currentOf` — never a stale one from a prior render. Listing it would
    // only force a recompute on every render (a fresh closure identity each
    // time), defeating the memo. Pinned by useDataFilter.test.ts's
    // "currentOf freshness" test.
    // eslint-disable-next-line react-hooks/exhaustive-deps -- `currentOf` deliberately excluded, see comment above.
  }, [active, filter]);

  const { kept, total } = useMemo(() => {
    const n = active?.data.time.length ?? 0;
    const out = active ? filteredOutRows(applicableFilter(active), active.data).size : 0;
    return { kept: n - out, total: n };
  }, [active]);
  const mismatched = active ? filter.length - applicableFilter(active).length : 0;

  /** Replace the whole filter with `next`, dropping inactive predicates. */
  function commit(next: DataFilter): void {
    if (!active) return;
    setDatasetFilter(active.id, next.filter(isActive));
  }

  /** Put `pred` in the place of this column's own entry (its group and on/off state stay), add it, or take the entry out. */
  function put(col: number, pred: ColumnFilter | null): void {
    const i = entryIndex(col);
    if (!pred || !isActive(pred)) commit(i >= 0 ? removeEntry(filter, i) : filter);
    else commit(i >= 0 ? replaceEntry(filter, i, pred) : addEntry(filter, pred, "and"));
  }

  function setRange(col: number, min: number | undefined, max: number | undefined): void {
    const pred: ColumnFilter = { col, kind: "range" };
    if (min !== undefined && Number.isFinite(min)) pred.min = min;
    if (max !== undefined && Number.isFinite(max)) pred.max = max;
    put(col, pred);
  }

  function toggleLevel(col: number, value: number): void {
    const colDesc = columns.find((c) => c.index === col);
    const levels = colDesc?.levels ?? [];
    const cur = currentOf(col);
    // Start from the current allowed set; default (no predicate) = all levels.
    const allowed = new Set(cur?.kind === "set" && cur.values ? cur.values : levels);
    if (allowed.has(value)) allowed.delete(value);
    else allowed.add(value);
    // All levels allowed → no constraint (drop the predicate).
    put(col, allowed.size === 0 || allowed.size === levels.length ? null : { col, kind: "set", values: [...allowed].sort((a, b) => a - b) });
  }

  function setTextEntry(name: string, entry: ColumnFilter | null): void {
    const i = filter.findIndex((f) => f.tname === name);
    if (!entry || !isActive(entry)) commit(i >= 0 ? removeEntry(filter, i) : filter);
    else commit(i >= 0 ? replaceEntry(filter, i, entry) : addEntry(filter, entry, "and"));
  }

  function clear(): void {
    if (active) clearDatasetFilter(active.id);
  }

  return {
    hasData: !!active,
    sheet: active ?? null,
    entries: filter,
    toggleEntry: (i) => commit(toggleEntry(filter, i)),
    removeEntry: (i) => commit(removeEntry(filter, i)),
    columns,
    kept,
    total,
    active: filter.some((e) => isActive(e) && !e.off),
    mismatched,
    setRange,
    toggleLevel,
    setTextEntry,
    clear,
    hideOnPlot: active?.filterHide === true,
    // Display only: analysis already drops filtered rows, so nothing is re-derived (no `touchDataset`); one undo step.
    setHideOnPlot: (on) => {
      if (!active || (active.filterHide === true) === on) return;
      recordHistory(on ? "hide filtered rows on the graph" : "show filtered rows on the graph");
      useApp.setState((s) => ({ datasets: s.datasets.map((d) => (d.id === active.id ? { ...d, filterHide: on ? true : undefined } : d)) }));
    },
  };
}
