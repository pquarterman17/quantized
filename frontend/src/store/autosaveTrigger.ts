// The autosave trigger — which store fields a .dwk persists, and whether a
// store change touched any of them — moved verbatim out of
// useWorkspaceAutosave.ts (MAIN_PLAN #42) under that module's 500-line
// ceiling, so the new `savedSampleProfiles` entry gets its own commented
// lines instead of being packed onto a neighbour's. useWorkspaceAutosave.ts
// re-exports both names, so every importer is unchanged.

import { defaultPlotView, type PlotView } from "../lib/plotview";
import type { AppState } from "./useApp";

let restoreDepth = 0;
/** Apply a project RESTORE's own state change (a saved fit put back on the
 *  canvas after an open, its lane-K redraw, a lazy book's reseed): it is what
 *  the file already says, not an edit, so the autosave subscriber neither
 *  marks the project dirty nor writes for it (lanes C/K review 3 R2). */
export function asRestore(apply: () => void): void {
  restoreDepth++;
  try {
    apply();
  } finally {
    restoreDepth--;
  }
}
/** Is a restore's own state change being applied right now? */
export const applyingRestore = (): boolean => restoreDepth > 0;

/** Every store field serialized into a .dwk workspace. Keep this list in one
 * place so autosave cannot silently omit a newly-persisted artifact — its
 * test file's "AutosaveState completeness sweep" cross-checks it against
 * lib/workspace.ts's real WorkspaceDoc shape so this can't drift unnoticed. */
export type AutosaveState = Pick<
  AppState,
  | "datasets"
  | "folders"
  | "activeId"
  | "selectedIds"
  | "expandedFolders"
  | "originFigures"
  // P2-1 (adversarial review, 2026-08-18): `originFidelity` persists
  // (lib/workspace.ts) and mutates independently via
  // store/originImport.ts's `addOriginFidelity` — no other tracked field
  // necessarily changes alongside it.
  | "originFidelity"
  | "smartFolders"
  | "reports" | "analysisResults"
  | "macroSteps"
  | "recalcMode"
  | "figureDocs"
  | "editableFigures"
  | "pages"
  | "pageSession" // the open Figure Page session is saved as `pageDraft` (lib/pageDraft.ts)
  | "plotWindows"
  | "focusedWindowId"
  // P2-1: persists (lib/workspace.ts) and mutates independently via
  // store/toolwindows.ts's setToolWindowLayout/toggleToolWindowCollapsed/
  // resetToolWindowPositions — dragging or collapsing a tool window
  // previously left the dirty marker false and scheduled no autosave.
  | "toolWindowLayout"
  | "windowLayout" // WORKSPACE_LAYOUT_PLAN: saved while windows mode is on; moves on its own (store/windowLayout.ts)
  | "layoutMode" // ...and switching the mode adds or drops that key (and v8)
  | "savedPlotSpecs"
  // P2-1: PR H's saved Quick Plot templates — persist, mutate independently
  // (store/quickPlotTemplates.ts), had no trigger here.
  | "quickPlotTemplates"
  // LIBRARY_WORKBOOK_UX_PLAN PR E2: the three Library-panel fields
  // store/libraryPanel.ts's header marks "transient, E2 owns persistence".
  | "librarySelection"
  | "workbookLastChild"
  | "expandedWorkbookIds"
  // Post-merge review fix: two more persisted fields with NO trigger here —
  // renameWorkbook/moveWorkbookToFolder only mutate `workbooks`, and saving/
  // deleting a named ROI only mutates `savedRois`, so either edit could sit
  // unsaved until some unrelated field also changed.
  | "workbooks"
  | "savedRois"
  // Audit P2.8: the per-dataset durable map views — persist (lib/workspace.ts)
  // and mutate on their own (store/mapView.ts's colour-limit/scale/colormap/
  // slice/annotation writers), so without a trigger here a colour limit typed
  // into the Inspector or a slice taken on the map left the title bar showing
  // clean right up to a crash. Same completeness-sweep class as `savedRois`
  // above. Merely OPENING a map is a pure lookup and changes nothing here.
  | "mapViews"
  // P2-1: PR L's saved-search Collections — persist, mutate independently
  // (store/collections.ts), had no trigger here. A Collection rename/save
  // left the title bar showing clean right up to a crash.
  | "collections"
  // PR L slice 2: the Details view's selected metadata columns — persist
  // (lib/workspace.ts), mutate independently (store/libraryDetailsColumns.ts),
  // same completeness-sweep class as collections/quickPlotTemplates above.
  | "visibleDetailsColumns"
  | "namedRanges" // ROW_RANGE_CONTRACT R4a (store/namedRanges.ts)
  | "ternaryFigures" // plan item 21: per-dataset ternary workshop settings (store/ternaryFiguresSlice.ts)
  // P1.3 wave 2 integration fix (finding 2): saved Plot Recipes — persist
  // (lib/workspace.ts), mutate independently (store/plotRecipes.ts's
  // save/rename/delete/duplicate CRUD), same completeness-sweep class as
  // collections/quickPlotTemplates above. Was already serialized by the
  // whole-state-spread save path with no trigger here — a recipe CRUD edit
  // left the title bar showing clean right up to a crash.
  | "plotRecipes"
  // MAIN_PLAN #42: named sample profiles — persist (lib/workspace.ts), mutate
  // independently (store/sampleProfiles.ts), same class as `collections`.
  | "savedSampleProfiles"
  | "projectNotes" | "projectComment" | "resultsLog" // lib/projectNotes.ts
  | "savedRecodeMappings" // gap audit 5 lane J: saved Recode mappings persist (store/sampleProfiles.ts)
  | "fitModelCarry" // P2.7: a refused fit-model merge grows it on its own (store/workspaceHydration.ts)
  // Gap audit 5 lane C (review N2): the focused window's fit curve is SAVED
  // content now (`windowsForSave` folds it into the window's document), and
  // most fits (Peak Analyzer, Quick Fit, equation, ODR, global, reflectivity)
  // and the band toggle change nothing else -- a reload lost them unless an
  // unrelated edit happened to save. Every writer replaces the object.
  | "fitOverlay"
  // ...and a Peak Analyzer fit's fitted background (`fitOf`), saved with it.
  | "baselineOverlay"
>;

/** The focused window's LIVE view: the singleton PlotView fields (axis
 *  formats and breaks, titles, reference lines, shades, stat mode, ...). A
 *  focused-window edit changes only these -- `plotWindows` is not touched
 *  until focus moves -- so they are part of the trigger too (figures
 *  integration: a reload lost every view-only edit of the window last in
 *  focus). The save itself already freezes them in (`windowsForSave()`).
 *  Comparing ~100 references per store change is cheap; the 800 ms
 *  debounce in useWorkspaceAutosave.ts keeps a drag or a zoom from writing
 *  more than once per pause. */
const LIVE_VIEW_KEYS = Object.keys(defaultPlotView()) as (keyof PlotView)[];

function liveViewChanged(state: object, prev: object): boolean {
  const s = state as Partial<Record<keyof PlotView, unknown>>;
  const p = prev as Partial<Record<keyof PlotView, unknown>>;
  return LIVE_VIEW_KEYS.some((k) => s[k] !== p[k]);
}

// WHAT COUNTS AS AN EDIT (the unsaved dot and the Save / Don't save / Cancel
// prompt). Every .dwk field is autosaved; all of them except pure navigation
// also mark the project edited:
//   edit:     data, masks, corrections, names, folders, workbooks, notes,
//             results, reports, figures, pages, recipes, templates, saved fits,
//             window layout, and every view (axis ranges, styles, titles,
//             which dataset a graph shows).
//   not edit: which Library rows are selected, and which folders and workbooks
//             are expanded. Theme, panels and preferences are not in the file.
// Unsure whether something is work -> it is an edit.
const NAVIGATION = ["selectedIds", "librarySelection", "workbookLastChild", "expandedFolders", "expandedWorkbookIds"] as const;

export function isProjectEdit(state: AutosaveState, prev: AutosaveState): boolean {
  return shouldAutosave({ ...state, ...Object.fromEntries(NAVIGATION.map((k) => [k, prev[k]])) }, prev);
}

export function shouldAutosave(state: AutosaveState, prev: AutosaveState): boolean {
  if (liveViewChanged(state, prev)) return true;
  return !(
    state.datasets === prev.datasets &&
    state.folders === prev.folders &&
    state.activeId === prev.activeId &&
    state.selectedIds === prev.selectedIds &&
    state.expandedFolders === prev.expandedFolders &&
    state.originFigures === prev.originFigures &&
    state.originFidelity === prev.originFidelity &&
    state.smartFolders === prev.smartFolders &&
    state.reports === prev.reports && state.analysisResults === prev.analysisResults &&
    state.macroSteps === prev.macroSteps &&
    state.recalcMode === prev.recalcMode &&
    state.figureDocs === prev.figureDocs &&
    state.editableFigures === prev.editableFigures &&
    state.pages === prev.pages && state.pageSession === prev.pageSession &&
    state.plotWindows === prev.plotWindows &&
    state.focusedWindowId === prev.focusedWindowId &&
    state.toolWindowLayout === prev.toolWindowLayout && state.windowLayout === prev.windowLayout && state.layoutMode === prev.layoutMode &&
    state.savedPlotSpecs === prev.savedPlotSpecs &&
    state.quickPlotTemplates === prev.quickPlotTemplates &&
    state.librarySelection === prev.librarySelection &&
    state.workbookLastChild === prev.workbookLastChild &&
    state.expandedWorkbookIds === prev.expandedWorkbookIds &&
    state.workbooks === prev.workbooks &&
    state.savedRois === prev.savedRois &&
    state.mapViews === prev.mapViews &&
    state.collections === prev.collections &&
    state.savedSampleProfiles === prev.savedSampleProfiles &&
    state.savedRecodeMappings === prev.savedRecodeMappings &&
    state.projectNotes === prev.projectNotes && state.projectComment === prev.projectComment && state.resultsLog === prev.resultsLog &&
    state.visibleDetailsColumns === prev.visibleDetailsColumns &&
    state.ternaryFigures === prev.ternaryFigures &&
    state.namedRanges === prev.namedRanges &&
    state.plotRecipes === prev.plotRecipes && state.fitModelCarry === prev.fitModelCarry &&
    state.fitOverlay === prev.fitOverlay &&
    // An estimated-baseline PREVIEW is not saved: only a fitted background counts.
    (state.baselineOverlay === prev.baselineOverlay || (!state.baselineOverlay?.fitOf && !prev.baselineOverlay?.fitOf))
  );
}
