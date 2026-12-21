// DATASET SELECTION + ACTIVATION, extracted from store/useApp.ts (audit P4.1,
// the eighth domain — "decompose high-risk frontend god-modules,
// characterization tests first"; store-size ratchet, MAIN_PLAN #2). Composed
// into the ONE useApp store exactly like ./datasetListEdits: `useApp` spreads
// `createDatasetSelectionSlice(set, get)` into the store, so every existing
// `useApp((s) => s.activeId)` selector and `getState().setActive(id)` call
// keeps working. A code boundary, not a second store.
//
// WHAT THIS MODULE OWNS: which dataset is active (plotted in the focused
// window), which rows are multi-selected, and the Worksheet tab's override —
// the `activeId`, `selectedIds` and `worksheetId` fields, declared and
// initialized HERE (an own-state slice, store/gadget.ts's shape) — plus the
// five actions that move them: `setActive`, `activateFromLibrary`,
// `toggleSelected`, `selectRange`, `selectIds`.
//
// Not exclusive write access: nearly every slice writes these fields as part
// of its own gesture (addDataset, removals, imports, splits, a .dwk load,
// undo/redo). This module owns the gestures whose whole job is selection.
//
// Cross-slice reach: `setActive` is the plot-intent primitive, so it rebinds
// the FOCUSED window through the windows slice's shared helpers —
// `retargetPassiveRebind` (a pinned focused window hands the rebind to
// another window, or a fresh one) then `focusedRebindPatch` (the rebind
// itself, shared verbatim with `rebindWindow`'s explicit-drop path). Both
// live in ./windows; this module only calls them.
//
// Contract: none of the five records its own undo step, toasts or records a
// macro step (the pinned-window path's `createWindow` pushes ITS "create
// window" step). `setActive` and the worksheet-intent branch of
// `activateFromLibrary` kick `ensureBookData` for the id (single-flight).
// The three selection actions never move `activeId`. Every action except a
// `selectIds` that leaves nothing selected exits the Library tree's
// folder/workbook selection (`librarySelection: null`, L0.25).
//
// WHAT IT MUST NOT IMPORT: nothing from `../components`, no React. Runtime
// imports are ../lib/grouping and ./windows only; ./useApp is TYPE-only, so
// the runtime import graph stays one-directional (useApp -> here -> windows).
//
// Characterization tests: store/datasetSelection.characterization.test.ts
// pins the exact keys every action writes (a poisoned whole-getState() diff),
// the window effects, the undo/toast/macro silence and the ensureBookData
// kicks. Written green against the pre-extraction useApp.ts and unchanged by
// the move.

import { isReportSheet } from "../lib/reportSheetKind";
import { isOriginBookDataset, isOriginMatrixBook } from "../lib/grouping";
import { is2DMap } from "../lib/mapdata";
import { openMapFromLibrary } from "./libraryMapOpen";
import type { AppState } from "./useApp";
import { switchDecorationReset } from "./windowDefaults";
import { focusedRebindPatch, focusWindowShowing, retargetPassiveRebind } from "./windows";

type SliceSet = (partial: Partial<AppState> | ((s: AppState) => Partial<AppState>)) => void;
type SliceGet = () => AppState;

export interface DatasetSelectionSlice {
  activeId: string | null;
  // Multi-selection for bulk ops (Delete key). `activeId` stays the plotted
  // "primary"; ctrl/shift-click extend `selectedIds` without changing the plot.
  selectedIds: string[];
  // WORKSHEET_PLAN item 15 ("origin book click opens…"): the Worksheet tab's
  // dataset override, set by `activateFromLibrary`'s worksheet-intent path
  // instead of `activeId` — `activeId` stays the FOCUSED plot window's bound
  // dataset (PlotStage/Inspector/every workshop MUST keep reading it
  // unchanged, per MULTI_PLOT_PLAN's facade). null = "no override"
  // (`Worksheet.tsx` falls back to `activeId`); `setActive` clears it.
  worksheetId: string | null;

  setActive: (id: string) => void;
  // WORKSHEET_PLAN item 15: the routed Library-click entry point — EVERY
  // "click/select a row" site (DatasetRow's plain click + pre-menu select,
  // the Library arrow-key nav, the worksheet's own sheet/book-switcher tabs)
  // calls THIS, never `setActive` directly, so they all honor the
  // `originBookClickOpens` preference the same way. Routes to a worksheet-
  // intent path (sets `worksheetId`, switches to the Worksheet tab, leaves
  // the focused plot window and its view untouched) for an Origin-project
  // dataset when the pref is "worksheet" (default); falls through to
  // `setActive` (unconditional plot-intent) for every non-Origin dataset,
  // and for an Origin one when the pref is "plot". `setActive` itself stays
  // the unconditional plot-intent primitive on purpose — explicit "Plot
  // (make active)", figure apply, and the worksheet's own Plot-selection/
  // Add-to-plot rebind (`lib/selectionplot` via `useWorksheetView.plotCols`)
  // all call it directly.
  activateFromLibrary: (id: string) => void;
  /** The Library's explicit OPEN of a worksheet row (double-click, Enter):
   *  `activateFromLibrary`, and an Origin book opened on its Worksheet also
   *  becomes the plotted data (re-audit #11), by the same B1 rule a CSV row
   *  follows. Selection-like routes (a click, a right-click, a sheet tab)
   *  keep `activateFromLibrary` alone. */
  openFromLibrary: (id: string) => void;
  toggleSelected: (id: string) => void;
  /** Shift-click; `shown` = the rows in the order a view shows them
   *  (default: the store's dataset order). */
  selectRange: (id: string, shown?: readonly string[]) => void;
  // Replace the multi-selection with an explicit id list (folder bulk ops,
  // item 8) — like ctrl-click, it never moves the plotted/active dataset.
  selectIds: (ids: string[]) => void;
}

/** A switch that drops ref lines/annotations/tick formats is undoable. A
 *  switch with nothing to drop stays out of the undo stack, and so does one
 *  whose dropped fields the top entry already restores (a facet/break/Origin
 *  apply records its own entry just before activating). */
function switchNeedsUndoEntry(s: AppState, id: string): boolean {
  const top = s.history.at(-1)?.snapshot.view as Record<string, unknown> | undefined;
  return s.activeId !== id && Object.keys(switchDecorationReset(s)).some((k) => top?.[k] !== s[k as keyof AppState]);
}

/** UX8-C: the Shift-click range anchor — the row of the last plain or
 *  Ctrl/Cmd click. Tree mode's plain click selects WITHOUT moving `activeId`,
 *  so anchoring on `activeId` made "click row 1, Shift-click row 10" select
 *  one row. Transient gesture state, so it lives beside the store, not in it
 *  (no undo, no .dwk, and no extra key on every applier that calls
 *  `setActive`). It is recorded WITH the `selectedIds` array its gesture
 *  wrote, and trusted only while that array is still the selection: any
 *  other path that replaces the selection (a window focus, an import, a
 *  duplicate, an undo, a test's setState) leaves it stale, and `selectRange`
 *  then falls back to the last selected row, else `activeId`. A Ctrl-click
 *  that deselects the anchor row keeps it (Finder). */
let anchor: { id: string; selection: readonly string[] } | null = null;
function noteAnchor(id: string, selection: readonly string[]): void {
  anchor = { id, selection };
}
function heldAnchor(selectedIds: readonly string[]): string | null {
  return anchor && anchor.selection === selectedIds ? anchor.id : null;
}

export function createDatasetSelectionSlice(set: SliceSet, get: SliceGet): DatasetSelectionSlice {
  return {
    activeId: null,
    worksheetId: null,
    selectedIds: [],

    setActive: (id) => {
      // Item 14 pin opt-out: a pinned focused window never follows a passive
      // plot intent — retarget it first (focus swap, or a fresh window), then
      // the normal focused-window rebind below lands on the new focus. The
      // rebind itself lives in `focusedRebindPatch` (hoisted, module level) so
      // `rebindWindow`'s explicit-drop path shares it verbatim.
      if (switchNeedsUndoEntry(get(), id)) get().recordHistory("switch dataset");
      retargetPassiveRebind(get(), id);
      set((s) => focusedRebindPatch(s, id));
      noteAnchor(id, get().selectedIds); // UX8-C
      // ORIGIN_FILE_DECODE_PLAN #38: a plain click covers the common "activate
      // a lazy book" path; the render-side hooks (PlotStage/WindowCanvas/
      // MultiPanelStage/WorksheetPane) cover the rest (multi-panel siblings,
      // whatever `addDataset` left active after a bulk import, a .dwk reload).
      get().ensureBookData(id);
    },
    // WORKSHEET_PLAN item 15 ("origin book click opens…" — owner: "clicking the
    // books tries to plot it all rather than open a spreadsheet like in
    // Origin"). An Origin-project dataset (`isOriginBookDataset`) routes to a
    // worksheet-intent activation — under the default pref: just switches the
    // Worksheet tab to `id` and collapses the row selection, WITHOUT touching
    // `activeId`, `plotWindows`, or any of the singleton view fields (Origin's
    // own model: opening a workbook never touches your graphs). Everything
    // else (a non-Origin dataset, or the pref set to "plot") falls through to
    // `setActive` — the unconditional plot-intent activation, unchanged.
    activateFromLibrary: (id) => {
      const s = get();
      const ds = s.datasets.find((d) => d.id === id);
      // Workflow and its Analysis Center are passive browsing surfaces that
      // follow Library selection. Route through the normal rebind so their
      // summary receives the new active worksheet, then restore the surface;
      // explicit plot actions still call setActive and reveal Plot/Map.
      if (s.stageTab === "technique" || s.stageTab === "analysis" || s.stageTab === "reflectometry") {
        if (ds && !focusWindowShowing(s, id)) retargetPassiveRebind(s, id, undefined, { protectEdits: true }); // figures audit B1, below
        get().setActive(id);
        set({ stageTab: s.stageTab });
        // A map whose window is already open comes forward (restored if minimized), so the map jobs, which
        // follow the map window in use, follow the click (pass 16 U-b). No window is opened for it.
        if (ds && is2DMap(ds.data) && s.plotWindows.some((w) => w.kind === "map" && w.datasetId === id)) openMapFromLibrary(id);
        return;
      }
      // Window layout only (owner decision 2026-11-24, plan m-1): a parser-flagged
      // 2-D map opens its OWN map window (or focuses it) and leaves the focused
      // plot window and `activeId` alone; the row still becomes the selection.
      if (ds && is2DMap(ds.data) && openMapFromLibrary(id)) {
        set({ selectedIds: [id], librarySelection: null });
        noteAnchor(id, get().selectedIds);
        return;
      }
      // An Origin matrix book opens in Map, as a heatmap — the view a matrix
      // is for (its worksheet is just X, Y, Z per cell, and its Plot default
      // a Z scatter).
      if (ds && isOriginMatrixBook(ds)) {
        if (!focusWindowShowing(s, id)) retargetPassiveRebind(s, id, undefined, { protectEdits: true });
        get().setActive(id);
        set({ stageTab: "map" });
        return;
      }
      // A fit report sheet always opens as a worksheet: a plot of its text codes is junk (lib/reportSheetKind.ts).
      if (ds && ((isOriginBookDataset(ds) && s.originBookClickOpens === "worksheet") || isReportSheet(ds))) {
        set({
          worksheetId: id,
          selectedIds: [id], // plain click collapses the selection, same as setActive
          stageTab: "worksheet", librarySelection: null, // L0.25: also exits folder/workbook selection
        });
        noteAnchor(id, get().selectedIds); // UX8-C
        // #38: WorksheetPane's own pending-effect covers the render-side
        // fetch once mounted; kick it here too (single-flight — harmless if
        // it's already in flight) so Library/Inspector consumers keying off
        // `pending` update without waiting for a mount.
        get().ensureBookData(id);
        return;
      }
      // Figures audit B1: opening a Library item never rebinds a window the
      // user has styled (Origin: graph windows are independent) — it lands in
      // an unedited window or a fresh one. Dropping the row onto a frame is
      // the explicit rebind (`rebindWindow`). An unknown id opens nothing.
      // A dataset another window already shows brings THAT window forward
      // (figures leftover f) instead of rebinding the focused one.
      if (ds && !focusWindowShowing(s, id)) retargetPassiveRebind(s, id, undefined, { protectEdits: true });
      get().setActive(id);
    },
    // Re-audit #11: double-clicking a CSV row switched the plot, an Origin
    // sheet only the Worksheet -- the Plot tab stayed on the previous data
    // while the title named the book. The explicit open now plots the book
    // too, through the same figures-audit B1 rule (a styled graph is never
    // rebound: the book lands in an unedited or a new window, so opening a
    // workbook still never touches your graphs), and keeps the Worksheet on
    // screen. Plain clicks, right-clicks and sheet tabs are unchanged.
    openFromLibrary: (id) => {
      get().activateFromLibrary(id);
      const s = get();
      const ds = s.datasets.find((d) => d.id === id);
      if (!ds || isReportSheet(ds) || s.activeId === id || s.stageTab !== "worksheet" || s.worksheetId !== id) return;
      if (!focusWindowShowing(s, id)) retargetPassiveRebind(s, id, undefined, { protectEdits: true });
      get().setActive(id);
      set({ worksheetId: id, stageTab: "worksheet" });
    },
    // Ctrl/Cmd-click: add or remove a row from the multi-selection WITHOUT changing
    // the plotted/active dataset (the plot only follows a plain click).
    toggleSelected: (id) =>
      set((s) => {
        const selectedIds = s.selectedIds.includes(id) ? s.selectedIds.filter((x) => x !== id) : [...s.selectedIds, id];
        noteAnchor(id, selectedIds); // UX8-C: a Ctrl-click moves the Shift anchor (Finder/Explorer)
        return {
          selectedIds,
          librarySelection: null, // L0.25: also exits folder/workbook selection (selectRange/setActive do the same)
        };
      }),
    // Shift-click: select the contiguous range from the anchor (the last
    // plain/Ctrl-clicked row — see `heldAnchor` — else the last selected row,
    // else activeId) to `id` in library order (or the view's `shown` order).
    // Neither the plot nor the anchor moves, so a second Shift-click re-ranges.
    selectRange: (id, shown) =>
      set((s) => {
        const order = [...new Set(shown ?? s.datasets.map((d) => d.id))];
        const held = heldAnchor(s.selectedIds);
        const anchor =
          (held != null && order.includes(held) ? held : null) ??
          [...s.selectedIds].reverse().find((x) => order.includes(x)) ??
          s.activeId ??
          id;
        const a = order.indexOf(anchor);
        const b = order.indexOf(id);
        if (a < 0 || b < 0) return { selectedIds: [id], librarySelection: null };
        const [lo, hi] = a <= b ? [a, b] : [b, a];
        const selectedIds = order.slice(lo, hi + 1);
        noteAnchor(anchor, selectedIds);
        return { selectedIds, librarySelection: null };
      }),
    // Explicit-list selection (folder "Select all" — item 8): de-duplicated and
    // clamped to live datasets; the plotted/active dataset stays put.
    selectIds: (ids) =>
      set((s) => {
        const live = new Set(s.datasets.map((d) => d.id));
        const selectedIds = [...new Set(ids)].filter((id) => live.has(id));
        // L0.25 coherence chokepoint (like activateFromLibrary/toggleSelected):
        // a live dataset selection displaces the tree's librarySelection.
        // UX8-C: a one-row selection (Tree mode's plain click) is the anchor.
        if (selectedIds.length === 1) noteAnchor(selectedIds[0], selectedIds);
        return { selectedIds, ...(selectedIds.length > 0 ? { librarySelection: null } : {}) };
      }),
  };
}
