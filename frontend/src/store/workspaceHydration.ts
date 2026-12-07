// WORKSPACE HYDRATION, extracted from store/useApp.ts (audit P4.1 —
// "decompose high-risk frontend god-modules, characterization tests first";
// store-size ratchet, MAIN_PLAN #2). Composed into the ONE useApp store
// instance exactly like ./plotViewSettings, ./reportsFigureDocs and
// ./viewAppliers — read store/windows.ts's header first: `useApp` spreads
// `createWorkspaceHydrationSlice(set, get)` into the store, so every
// existing `useApp((s) => ...)` selector and `useApp.getState().loadWorkspace(...)`
// call keeps working. This file is a code boundary, not a second store.
//
// WHAT THIS MODULE OWNS: replacing (or additively joining) the WHOLE library
// from a `.dwk` — `loadWorkspace` (the autosave restore on startup AND an
// explicit File ▸ Open .dwk both run it; a legacy v1 doc's `group` strings
// get promoted to folders (item 6) either way, exactly once) and
// `appendWorkspace` (Origin's "Append Project", MAIN_PLAN #16 — the additive
// opposite: only the flat dataset list + referenced workbooks join the
// CURRENT library; `activeId`, `plotWindows`, every view-state field, and
// the existing datasets are left completely alone).
//
// `appendWorkspace` itself is a ONE-LINE delegate to `runAppendWorkspace`,
// at the bottom of this module. Its pure merge engine is click-deferred: an
// append is an explicit File-menu action, so making every launch parse that
// uncommon path would spend eager bytes for no startup benefit.
//
// WHAT IT DOES NOT OWN, deliberately:
//   - the FIELDS themselves. They stay declared (and initialized) on
//     `AppState` in store/useApp.ts, same shape as every earlier P4.1
//     extraction — this cluster WRITES nearly all of them (a full-library
//     replace has to), but plenty of OTHER actions read and write them too.
//   - `saveWorkspaceToFile`/`saveWorkspace` (the write half of MAIN_PLAN
//     #16/#38) — those stay in useApp.ts, thin delegates to
//     store/workspaceIO.ts (lazily, via store/workspaceIOLazy.ts).
//   - the actual `.dwk` (de)serialize logic (`lib/workspace.ts` and its
//     `workspaceDatasetParse.ts`/`workspaceSerialize.ts`/`workspaceMerge.ts`
//     siblings) and the folder-migration primitive (`lib/foldertree.ts`).
//     This module sequences them onto the store; it decides nothing about
//     what a `.dwk` byte means.
//
// WHAT IT MUST NOT IMPORT: nothing from `../components`, and no React — this
// is store-layer code (architecture.test.ts's "store/ layering guard" enforces
// it; the grandfathered set is three files and only shrinks). Only `lib/`
// pure helpers, sibling store modules, and the `AppState` TYPE from ./useApp
// (type-only, so the runtime import graph stays one-directional:
// useApp -> here).
//
// Characterization tests: store/workspaceHydration.characterization.test.ts
// pins, for both actions and every branch, the exact set of top-level store
// keys each call changes (a poisoned whole-getState() diff), the
// conditionally-PRESENT `toolWindowLayout` key and PlotView-field spread,
// the mapPaintedLimits/mapViews P2.8 reset, and appendWorkspace's undo-entry
// ordering. Written and run GREEN against the pre-extraction code in
// useApp.ts, and passes byte-unchanged against this module.

import { runLazy } from "../lib/runLazy";
import type { LoadedWorkspace, WorkspaceState } from "../lib/workspace";
import { moreActions } from "./moreActionsLazy";
import { toast } from "./toasts";
import type { AppState } from "./useApp";

type SliceSet = (partial: Partial<AppState> | ((s: AppState) => Partial<AppState>)) => void;
type SliceGet = () => AppState;

/** What `loadWorkspace` takes: any workspace state, plus — from a parsed
 *  file — its fit models to merge into the library. That field is kept OUT of
 *  `WorkspaceState` so no save can ever serialize a parsed file's models
 *  (lib/fitModelsProject.ts). */
export type WorkspaceToLoad = WorkspaceState & Pick<LoadedWorkspace, "projectFitModels" | "projectTemplates" | "windowPages">;

export interface WorkspaceHydrationSlice {
  // `skipLayout` (PR E2 "Open without layout…") ignores plotWindows/
  // focusedWindowId/toolWindowLayout, falling through to the same default.
  loadWorkspace: (ws: WorkspaceToLoad, options?: { skipLayout?: boolean }) => void;
  // Append a second .dwk's datasets into the CURRENT library (Origin's
  // "Append Project", MAIN_PLAN #16) — the additive opposite of
  // loadWorkspace: only the flat dataset list joins (collision-free ids +
  // names, see lib/workspace.mergeWorkspace); activeId, plotWindows, every
  // view-state field, and the existing datasets are left completely alone.
  appendWorkspace: (ws: LoadedWorkspace) => Promise<boolean>;
  // Wipe the whole library (datasets + folders + figures + selection + view
  // state) — the File ▸ Remove all command. Moved here from useApp.ts
  // (2026-09-25, P2.5) because it IS loadWorkspace with an empty workspace.
  clearAll: () => void;
  /** Identity of the current document: a fresh value on every loadWorkspace (Open, restore, Remove
   *  all), restored by undo/redo. The browser save handle is bound to it (lib/browserFileHandle.ts). */
  docEpoch: number;
}

export function createWorkspaceHydrationSlice(set: SliceSet, get: SliceGet): WorkspaceHydrationSlice {
  const lz = moreActions(set, get);
  return {
    docEpoch: 0,
    // Slice 40: the load and the Remove all run from store/workspaceHydrationRun.ts.
    loadWorkspace: lz.loadWorkspace,
    appendWorkspace: (ws) => (relinkLoadedGraphs(ws.datasets), runAppendWorkspace(set, get, ws)),
    clearAll: lz.clearAll,
  };
}

/** A loaded live multi-dataset graph (`linkedCurves`) re-links to its sources:
 *  the watcher (store/linkedCurvesSync.ts, on demand) re-assembles it. */
export function relinkLoadedGraphs(datasets: WorkspaceToLoad["datasets"]): void {
  if (datasets.some((d) => d.linkedCurves)) void import("./linkedCurvesSync").then((m) => m.watchLinkedCurves(), () => undefined);
}


/** Append Project (MAIN_PLAN #16, workbook transfer LIBRARY_WORKBOOK_UX_PLAN
 *  PR A4): join a freshly-parsed .dwk's flat dataset list AND its referenced
 *  workbooks into the currently loaded library. See
 *  lib/workspaceMerge.mergeWorkspace for the full reference-field matrix of
 *  what is (and deliberately isn't) merged in. `recordHistory` runs BEFORE
 *  the mutation, and `workbooks` is already part of `HistorySnapshot`
 *  (history.ts), so undo restores the pre-append workbook list for free —
 *  same as it already does for `datasets`. */
async function runAppendWorkspace(set: SliceSet, get: SliceGet, ws: LoadedWorkspace): Promise<boolean> {
  const n = ws.datasets.length;
  if (n === 0) {
    toast("workspace has no datasets to append", "danger");
    return false;
  }
  // Load before recording history: a rotated/missing lazy chunk must leave
  // the project and its undo stack completely untouched. The merge engine
  // and the commit below arrive together (bundle diet slice 30).
  const { appendWorkspaceRun } = await runLazy(
    "Loading project append…",
    () => import("./appendWorkspaceRun"),
  );
  return appendWorkspaceRun(set, get, ws, n);
}
