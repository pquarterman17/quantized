// Row state — per-row EXCLUSION (#50), the transient row SELECTION that feeds
// it, and the per-column data FILTER (#53). Extracted out of useApp.ts under
// the store-size ratchet (architecture.test.ts's STORE_PINS), the same
// self-contained-feature-out pattern as store/datasetMeta.ts and
// store/dataIntake.ts: one import line, one word on AppState's extends clause,
// one creator-spread line. `datasets` and `selection` stay plain fields on the
// composed AppState — this slice owns `selection` and mutates the shared
// `datasets` through set/get like every other slice.
//
// The extraction is what FUNDS the pending guard below: useApp.ts sat 2 lines
// under its pin, and the repo's rule is to extract a cohesive sibling rather
// than shave comments to fit a ceiling.
//
// BUG-009 (plans/BUGS_AND_ISSUES.md): a write requested against a lazy Origin
// preview resolves the full book and then applies to real data automatically.
// It never records preview row indices. Clears remain immediate and invalidate
// older queued writes, so a late resolution cannot undo a newer user command.
//
// WHAT IS DELIBERATELY *NOT* GUARDED: `clearRowExclusions` and
// `clearDatasetFilter`. Clearing cannot lose user intent — it destroys a
// preference rather than recording one, and it is precisely what
// `installBookData` itself does a moment later. Refusing a clear would instead
// TRAP a user looking at exclusions they want gone, so the guard would create
// the lockout it exists to prevent. Pinned by a test in BOTH directions.
//
// HOW row state and `pending` come to coexist — corrected in review, because
// the first version of this note named the wrong path. It is NOT a reimport:
// `store/reimport.ts` sets `pending: undefined` in the same updater it writes,
// which is exactly why that file sits in `PENDING_EDIT_EXEMPT`. `pending` is
// only ever SET on a brand-new dataset (`store/importDatasets.ts`). The
// reachable path is the `.dwk` ROUND TRIP: `lib/workspaceSerialize.ts` writes
// `excludedRows`, `filter` and `pending` independently, and
// `lib/workspaceDatasetParse.ts` restores all three independently, on both open
// and Append-workspace. So a document saved by a pre-guard build — or a
// hand-edited one — loads pending WITH row state, and the unguarded clear is
// what lets the user get rid of it.
//
// RECALC: exclusions and filters are part of a dataset's ANALYSIS VIEW, so every
// write below ends with `touchDataset(id)`, exactly as a cell edit does. That
// marks linked derived worksheets and committed outputs stale (or recalculates
// them in "auto"; "off" tracks nothing) through the engine's own 400 ms
// debounce, so a slider storm yields one pass. Snapshot results need no mark:
// their freshness is the analysis-view fingerprint, read on demand.
//
// This is the first resolve-then-apply slice. Cell edits, computed columns,
// level order, recode and local analysis guards still use the older refusal
// contract and remain tracked in BUG-009.

import { isActive } from "../lib/datafilter";
import type { ColumnFilter, DataFilter } from "../lib/types";
import { moreActions } from "./moreActionsLazy";
import { resolvePendingEdit } from "./pendingEdit";
import { datasetOf, editEpoch, invalidateEdits } from "./rowStateShared";
import type { AppState } from "./useApp";

export interface RowStateSlice {
  // Row state (#50): persistent per-row exclusion on a dataset. Excluded rows
  // stay visible but drop from analysis everywhere; round-trips .dwk.
  toggleRowExcluded: (id: string, row: number) => void;
  setRowsExcluded: (id: string, rows: number[]) => void;
  clearRowExclusions: (id: string) => void;
  // Row selection (#50 selection dimension): a transient brush on the active
  // dataset. `selection` is null or {datasetId, rows}; it is "live" only when its
  // datasetId matches activeId, so switching datasets naturally drops it (no
  // reset wiring). This is the Stage "Worksheet" tab's channel only — an MDI
  // document window uses its own independent one (`worksheetSelections`,
  // GUI_INTERACTION #14, store/worksheetSelection.ts). The bulk actions turn a
  // selection into persistent exclusions; their optional `windowId` targets
  // that per-window map instead (omit it for the Stage tab's own selection).
  selection: { datasetId: string; rows: number[] } | null;
  toggleRowSelected: (row: number) => void;
  setRowSelection: (rows: number[]) => void;
  clearRowSelection: () => void;
  excludeSelectedRows: (windowId?: string) => void;
  keepOnlySelectedRows: (windowId?: string) => void;
  // Local data filter (#53): non-destructive per-column predicates that narrow
  // the analysis view of a dataset. Only active predicates are stored.
  setDatasetFilter: (id: string, filter: DataFilter) => void;
  clearDatasetFilter: (id: string) => void;
  /** The filter's "hide filtered rows on the plot" tick (`Dataset.filterHide`): one undo step; display only. */
  setFilterHide: (id: string, on: boolean) => void;
}

/** Are these two filters the same CONSTRAINT? Compared field by field rather
 *  than by JSON, so key order cannot make two identical filters look different,
 *  and an absent filter reads equal to an empty one (both mean "no
 *  constraint" — `setDatasetFilter` stores `undefined` for an empty list). */
function sameFilter(a: DataFilter | undefined, b: readonly ColumnFilter[]): boolean {
  const left = a ?? [];
  if (left.length !== b.length) return false;
  return left.every((p, i) => {
    const q = b[i];
    return (
      p.col === q.col &&
      p.kind === q.kind &&
      p.min === q.min &&
      p.max === q.max &&
      (p.values?.length ?? -1) === (q.values?.length ?? -1) &&
      (p.values ?? []).every((v, k) => v === (q.values ?? [])[k])
    );
  });
}

export function createRowStateSlice(
  set: (partial: Partial<AppState> | ((s: AppState) => Partial<AppState>)) => void,
  get: () => AppState,
): RowStateSlice {
  // Slice 39: five actions only lazy chunks call run from store/rowStateRun.ts.
  const lz = moreActions(set, get);
  return {
    selection: null,

    toggleRowExcluded: lz.toggleRowExcluded,

    setRowsExcluded: lz.setRowsExcluded,

    // NOT pending-guarded, deliberately — see the module header.
    clearRowExclusions: (id) => {
      invalidateEdits(`rows:${id}`);
      get().recordHistory("clear row exclusions");
      set((s) => ({
        datasets: s.datasets.map((d) => (d.id === id ? { ...d, excludedRows: undefined } : d)),
      }));
      get().touchDataset(id);
    },

    toggleRowSelected: lz.toggleRowSelected,

    setRowSelection: (rows) => {
      const id = get().activeId;
      if (id == null) return;
      const clean = [...new Set(rows)].sort((a, b) => a - b);
      set(() => ({ selection: clean.length ? { datasetId: id, rows: clean } : null }));
    },

    clearRowSelection: () => set(() => ({ selection: null })),

    excludeSelectedRows: lz.excludeSelectedRows,

    keepOnlySelectedRows: lz.keepOnlySelectedRows,

    setDatasetFilter: (id, filter) => {
      const ds = datasetOf(get, id);
      if (!ds) return;
      const epoch = editEpoch(`filter:${id}`);
      if (resolvePendingEdit(get, ds, "filtering", () => {
        if (editEpoch(`filter:${id}`) !== epoch) return false;
        get().setDatasetFilter(id, filter);
      })) return;
      // Group S: the filter is part of the dataset's ANALYSIS VIEW exactly as
      // `excludedRows` is, and every exclusion path above records history.
      // This one did not, which cost more than a missing "Undo data filter":
      // `filter` LIVES ON the dataset, so it is inside every snapshot, and
      // skipping the record also skipped the `future: []` that every edit owes
      // redo. So an undo of some LATER unrelated action silently reverted the
      // filter too, and a redo across a filter edit destroyed it.
      //
      // COALESCED, not plain: both controls that reach here fire per `input`
      // event (see `recordHistoryCoalesced`), so one entry per editing run.
      // Keyed per dataset — filtering A then B must stay two undo steps.
      const next = filter.filter(isActive);
      // Review round: a filter edit that changes NOTHING must record nothing.
      // It is reachable — `DataFilterPanel`'s NumberField commits `undefined`
      // when you type a bound and erase it (`parseBound("")`), and toggling a
      // level off and back on lands on the same predicate set. The
      // unconditional record pushed a phantom entry whose snapshot equals the
      // present AND wiped `future`, inverting this group's own second bug into
      // "a filter NON-change invalidates redo".
      if (sameFilter(ds.filter, next)) return;
      get().recordHistoryCoalesced("data filter", `filter:${id}`);
      set((s) => ({
        datasets: s.datasets.map((d) =>
          d.id === id ? { ...d, filter: next.length ? next : undefined, ...(next.length ? {} : { filterHide: undefined }) } : d,
        ),
      }));
      get().touchDataset(id);
    },

    // NOT pending-guarded, deliberately — see the module header.
    clearDatasetFilter: (id) => {
      invalidateEdits(`filter:${id}`);
      // Nothing to clear is not an edit: recording here would push an undo
      // entry for a no-op, and (worse) break a preceding "data filter" run's
      // coalescing so the next slider nudge started a second entry.
      const ds = datasetOf(get, id);
      if (!ds?.filter) return;
      // Its OWN label, and deliberately NOT coalesced: clearing is a discrete
      // gesture with a discrete intent, and it must not fold into the editing
      // run that preceded it — undoing a clear should give the filter back, not
      // rewind to before the filter existed.
      get().recordHistory("clear data filter");
      set((s) => ({
        datasets: s.datasets.map((d) => (d.id === id ? { ...d, filter: undefined, filterHide: undefined } : d)),
      }));
      get().touchDataset(id);
    },

    // Display only: analysis already drops filtered rows, so nothing is re-derived (no `touchDataset`) and the lazy
    // preview needs no guard; the tick says nothing about row numbers.
    setFilterHide: (id, on) => {
      const ds = datasetOf(get, id);
      if (!ds || (ds.filterHide === true) === on) return;
      get().recordHistory(on ? "hide filtered rows on the plot" : "show filtered rows on the plot");
      set((s) => ({ datasets: s.datasets.map((d) => (d.id === id ? { ...d, filterHide: on ? true : undefined } : d)) }));
    },
  };
}
