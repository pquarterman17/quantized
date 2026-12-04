// The bodies of five row-state actions that only lazy chunks call (bundle diet
// slice 39, `plans/BUNDLE_HEADROOM.md`), moved verbatim out of the entry chunk:
// toggle / set row exclusion, toggle row selection, and Exclude / Keep only
// selected rows. store/moreActionsLazy.ts is the eager proxy; store/rowState.ts
// keeps the interface and the doc comments.
import { keepOnlyExcluded, mergeExcluded, sanitizeExcluded, toggleExcluded } from "../lib/rowstate";
import { resolvePendingEdit } from "./pendingEdit";
import type { RowStateSlice } from "./rowState";
import { datasetOf, editEpoch } from "./rowStateShared";
import type { AppState } from "./useApp";

type SliceSet = (partial: Partial<AppState> | ((s: AppState) => Partial<AppState>)) => void;
type SliceGet = () => AppState;

export type RowStateRun = Pick<
  RowStateSlice,
  "toggleRowExcluded" | "setRowsExcluded" | "toggleRowSelected" | "excludeSelectedRows" | "keepOnlySelectedRows"
>;

// #14: the live selection for excludeSelectedRows/keepOnlySelectedRows — a
// document window's own map entry, or the legacy active-dataset singleton
// for the Stage tab (`windowId` omitted); same stale-datasetId guard either way.
function worksheetOrActiveSelection(
  s: AppState,
  windowId: string | undefined,
): { datasetId: string; rows: number[] } | null {
  if (windowId) return s.worksheetSelections[windowId] ?? null;
  const id = s.activeId;
  return id != null && s.selection?.datasetId === id ? s.selection : null;
}

export function createRowStateRun(set: SliceSet, get: SliceGet): RowStateRun {
  return {
    toggleRowExcluded: (id, row) => {
      const ds = datasetOf(get, id);
      if (!ds) return;
      const epoch = editEpoch(`rows:${id}`);
      if (resolvePendingEdit(get, ds, "excluding rows", () => {
        if (editEpoch(`rows:${id}`) !== epoch) return false;
        get().toggleRowExcluded(id, row);
      })) return;
      get().recordHistory("row exclusion");
      set((s) => ({
        datasets: s.datasets.map((d) => {
          if (d.id !== id) return d;
          const next = toggleExcluded(d.excludedRows, row);
          return { ...d, excludedRows: next.length ? next : undefined };
        }),
      }));
      get().touchDataset(id);
    },
    setRowsExcluded: (id, rows) => {
      const ds = datasetOf(get, id);
      if (!ds) return;
      const epoch = editEpoch(`rows:${id}`);
      if (resolvePendingEdit(get, ds, "excluding rows", () => {
        if (editEpoch(`rows:${id}`) !== epoch) return false;
        get().setRowsExcluded(id, rows);
      })) return;
      get().recordHistory("row exclusion");
      set((s) => ({
        datasets: s.datasets.map((d) => {
          if (d.id !== id) return d;
          // Note this clamp is against the PREVIEW row count on a pending
          // dataset — another reason the guard above has to come first.
          const clean = sanitizeExcluded(rows, d.data.time.length);
          return { ...d, excludedRows: clean.length ? clean : undefined };
        }),
      }));
      get().touchDataset(id);
    },
    toggleRowSelected: (row) => {
      const id = get().activeId;
      if (id == null) return;
      set((s) => {
        const cur = s.selection?.datasetId === id ? s.selection.rows : [];
        const rows = cur.includes(row)
          ? cur.filter((r) => r !== row)
          : [...cur, row].sort((a, b) => a - b);
        return { selection: rows.length ? { datasetId: id, rows } : null };
      });
    },
    excludeSelectedRows: (windowId) => {
      const sel = worksheetOrActiveSelection(get(), windowId);
      if (!sel?.rows.length) return;
      const ds = datasetOf(get, sel.datasetId);
      if (!ds) return;
      const epoch = editEpoch(`rows:${sel.datasetId}`);
      if (resolvePendingEdit(get, ds, "excluding rows", () => {
        if (editEpoch(`rows:${sel.datasetId}`) !== epoch) return false;
        get().recordHistory("row exclusion");
        set((s) => ({
          datasets: s.datasets.map((d) =>
            d.id === sel.datasetId ? { ...d, excludedRows: mergeExcluded(d.excludedRows, sel.rows) } : d,
          ),
        }));
        get().touchDataset(sel.datasetId);
        if (windowId) get().clearWorksheetRowSelection(windowId);
        else set(() => ({ selection: null }));
      })) return;
      get().recordHistory("row exclusion");
      set((s) => ({
        datasets: s.datasets.map((d) =>
          d.id === sel.datasetId ? { ...d, excludedRows: mergeExcluded(d.excludedRows, sel.rows) } : d,
        ),
      }));
      get().touchDataset(sel.datasetId);
      if (windowId) get().clearWorksheetRowSelection(windowId);
      else set(() => ({ selection: null }));
    },
    keepOnlySelectedRows: (windowId) => {
      const sel = worksheetOrActiveSelection(get(), windowId);
      if (!sel?.rows.length) return;
      const ds = datasetOf(get, sel.datasetId);
      if (!ds) return;
      const epoch = editEpoch(`rows:${sel.datasetId}`);
      if (resolvePendingEdit(get, ds, "excluding rows", (resolved) => {
        if (editEpoch(`rows:${sel.datasetId}`) !== epoch) return false;
        get().recordHistory("row exclusion");
        set((s) => ({
          datasets: s.datasets.map((d) => d.id === sel.datasetId
            ? { ...d, excludedRows: keepOnlyExcluded(sel.rows, resolved.data.time.length) }
            : d),
        }));
        get().touchDataset(sel.datasetId);
        if (windowId) get().clearWorksheetRowSelection(windowId);
        else set(() => ({ selection: null }));
      })) return;
      get().recordHistory("row exclusion");
      set((s) => ({
        datasets: s.datasets.map((d) =>
          // `keepOnlyExcluded` takes the COMPLEMENT over `time.length`, so on a
          // pending dataset it would build that complement over the preview's
          // row count — the guard above is what keeps that from happening.
          d.id === sel.datasetId ? { ...d, excludedRows: keepOnlyExcluded(sel.rows, d.data.time.length) } : d,
        ),
      }));
      get().touchDataset(sel.datasetId);
      if (windowId) get().clearWorksheetRowSelection(windowId);
      else set(() => ({ selection: null }));
    },
  };
}
