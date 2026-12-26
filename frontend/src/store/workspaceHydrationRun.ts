// The bodies of loadWorkspace and clearAll, and the fit-model adoption they and
// Append Project share (bundle diet slice 40, `plans/BUNDLE_HEADROOM.md`), moved
// verbatim out of the entry chunk. Open, the autosave restore and Remove all are
// all user-driven or lazy-chunk calls, and the readers of what they leave
// (lib/openWorkspaceReplace.ts, lib/autosaveRestoreApply.ts,
// commands/fileCommandsLazy.ts) hold back for the bodies through
// store/moreActionsReady.ts. store/moreActionsLazy.ts is the eager proxy;
// store/workspaceHydration.ts keeps the interface, the doc comments and `docEpoch`.
import { queueToolRestore } from "./toolRestore";
import { bookDefaultHiddenChannels, defaultErrKeys } from "../lib/errorbars";
import { migrateGroupsToFolders } from "../lib/foldertreeMigrate";
import { forgetPagesShown } from "../lib/originSamePage";
import { sanitizeVisibleDetailsColumns } from "../lib/libraryDetailsColumnsSanitize";
import { hydrateView } from "../lib/plotview";
import { takeUnlistedFitRecords } from "../lib/unlistedFitRecords";
import { sanitizeTechniqueViewMemory } from "../lib/techniqueViewMemorySanitize";
import { nextStageTab } from "../lib/stagetab";
import { sanitizeDocumentBackedPlotWindows } from "../lib/windowDocumentPersistence";
import { workspaceCodecOrReport } from "../lib/workspaceCodecLazy";
import { nextFolderId } from "./idSeq";
import { carryGrewFrom, grownCarry } from "./recipeFidelity";
import { sanitizeMapViews } from "../lib/mapViewSanitize";
import type { AppState } from "./useApp";
import { focusTransientReset, mainWindow } from "./windows";
import { loadWindowOverlays } from "./windowOverlaysLazy";
import { announceWorkspaceReplace } from "./workspaceReplace";
import { relinkLoadedGraphs, type WorkspaceHydrationSlice, type WorkspaceToLoad } from "./workspaceHydration";
import { pageDraftHydration } from "./pageDraftHydrate";

type SliceSet = (partial: Partial<AppState> | ((s: AppState) => Partial<AppState>)) => void;
type SliceGet = () => AppState;

export type WorkspaceHydrationRun = Pick<WorkspaceHydrationSlice, "loadWorkspace" | "clearAll">;

let epochSeq = 0; // unique across undo, so a restored old epoch can never collide with a new one

export function createWorkspaceHydrationRun(set: SliceSet, get: SliceGet): WorkspaceHydrationRun {
  return {
    // Replace the whole library with a restored workspace (from a .dwk file).
    // Resets every per-dataset view (channels, styles, axis limits) and drops the
    // overlays/markers tied to the old datasets — same hygiene as setActive.
    // Runs on BOTH triggers that call this action: the autosave restore on
    // startup, and an explicit File ▸ Open .dwk — so a legacy v1 doc's `group`
    // strings get promoted to folders (item 6) either way, exactly once.
    loadWorkspace: (ws, options) => {
      set((s) => {
        const skipLayout = options?.skipLayout ?? false; // PR E2, see AppState doc
        // v1/legacy compat: promote any un-foldered `Dataset.group` into a
        // root-level folder before anything else reads `datasets`/`folders` —
        // idempotent, so reloading an already-migrated workspace is a no-op.
        const migrated = migrateGroupsToFolders(ws.folders ?? [], ws.datasets, nextFolderId);
        const datasets = migrated.datasets;
        // Restore the persisted active/selection (v2); v1 or a stale id falls back
        // to the first dataset. Folders + expansion come straight from the doc
        // (plus any folder the group migration just created, auto-revealed).
        const active =
          ws.activeId && datasets.some((d) => d.id === ws.activeId)
            ? ws.activeId
            : (datasets[0]?.id ?? null);
        const activeDs = active ? (datasets.find((d) => d.id === active) ?? null) : null;
        const selected = (ws.selectedIds ?? []).filter((id) => datasets.some((d) => d.id === id));
        // L0.25: the [active] fallback below is a store-level synthesis with
        // no basis in the doc — a non-null librarySelection wins outright.
        const restoredLibrarySelection = ws.librarySelection ?? null;
        // Plot windows (item 7): restore a persisted layout when the doc has one;
        // the document-aware boundary validates it and clamps dead refs. Otherwise (a v1-v6
        // doc with no `plotWindows`, or a genuinely fresh workspace) collapse
        // back to the ≥1-window invariant's single maximized window, bound to
        // the newly-restored active dataset, with a fresh view — unchanged
        // from before item 7.
        const win = mainWindow(active);
        const dsIds = new Set(datasets.map((d) => d.id));
        const migrationWarnings = [...(ws.migrationWarnings ?? [])];
        // skipLayout: an empty `restored` falls through to the fresh-window path.
        const restored = skipLayout
          ? []
          : sanitizeDocumentBackedPlotWindows(ws.plotWindows, dsIds, migrationWarnings);
        const migrationNotice = migrationWarnings[0] ? ` — ${migrationWarnings[0]}${migrationWarnings.length > 1 ? ` (+${migrationWarnings.length - 1} more)` : ""}` : "";
        // Items 11/17: the ≥1-window invariant is specifically ≥1 PLOT window —
        // non-plot kinds (snapshot / worksheet / map) can't hold focus, so a
        // doc whose surviving windows are all non-plot still gets the fresh
        // maximized main window appended; focus then falls back to the first plot window.
        const restoredHasPlot = restored.some((w) => w.kind === "plot");
        const plotWindows = restoredHasPlot ? restored : [...restored, win];
        const focusedWindowId =
          restoredHasPlot &&
          ws.focusedWindowId &&
          plotWindows.some((w) => w.id === ws.focusedWindowId && w.kind === "plot")
            ? ws.focusedWindowId
            : (plotWindows.find((w) => w.kind === "plot") ?? plotWindows[0]).id;
        // A restored layout carries its own PlotView per window — hydrate the
        // FOCUSED one into the live singleton fields immediately so it renders
        // right away, the same "focused window's live view ≡ singletons"
        // invariant `focusWindow`/`closeWindow` already uphold. Null in the
        // legacy/fresh case, so every singleton field below falls through to
        // EXACTLY today's reset (including the errKeys/hiddenChannels smart
        // defaults derived from the active dataset) — zero behavior change
        // when there's no persisted layout to restore.
        const restoredView = restoredHasPlot
          ? hydrateView(plotWindows.find((w) => w.id === focusedWindowId)!.view)
          : null;
        // The layout's open tool windows come back once the layout host draws it.
        queueToolRestore(skipLayout ? {} : (ws.windowLayout?.placements ?? {}));
        return {
          docEpoch: ++epochSeq,
          datasets,
          folders: migrated.folders,
          // MUST be explicit — `set()` merges a PARTIAL state, so omitting this
          // silently leaves the PREVIOUS project's workbooks in place on the
          // newly opened one (a v1-v3 doc has no `workbooks` field at all, and
          // TypeScript won't catch a missing key in an object literal here).
          workbooks: ws.workbooks ?? [],
          expandedFolders: [...new Set([...(ws.expandedFolders ?? []), ...migrated.createdFolderIds])],
          // L0.25/PR E2: restore what THIS doc carries (parseWorkspace already
          // sanitized it), never the PREVIOUS project's stale value.
          librarySelection: restoredLibrarySelection,
          expandedWorkbookIds: ws.expandedWorkbookIds ?? [],
          workbookLastChild: ws.workbookLastChild ?? {},
          activeId: active,
          // item 15: transient UI (like `stageTab`) — a fresh load falls back to activeId.
          worksheetId: null,
          worksheetSelections: {}, // #14: also transient — never round-trips
          // A restored tree selection wins outright, no [active] synthesis.
          selectedIds: restoredLibrarySelection ? [] : selected.length ? selected : active ? [active] : [],
          originFigures: ws.originFigures ?? [], // restored from the .dwk (v2 persists them)
          originFidelity: ws.originFidelity ?? [],
          smartFolders: ws.smartFolders ?? [], // saved queries (item 9) — .dwk persists them
          reports: ws.reports ?? [], // report sheets (#36) — .dwk v2 persists them
          analysisResults: takeUnlistedFitRecords(ws.analysisResults ?? []), // a Quick Fit curve's record is held, never listed (lib/unlistedFitRecords.ts)
          openReportId: null,
          openAnalysisResultId: null,
          macroSteps: ws.macroSteps ?? [], // typed pipeline (#6) — .dwk v3
          recalcMode: ws.recalcMode ?? "auto", // recalc engine (#1) — .dwk v3
          figureDocs: ws.figureDocs ?? [], // figure documents (#12) — .dwk v3
          editableFigures: ws.editableFigures ?? [],
          pages: ws.pages ?? [], ...pageDraftHydration(ws.pageDraft), // the Figure Page window's saved session (lib/pageDraft.ts)
          figureDocSeed: null, figurePublicationSession: null, pageDocSeed: null,
          savedPlotSpecs: ws.savedPlotSpecs ?? [], // named graphs (#11) — .dwk v3
          quickPlotTemplates: ws.quickPlotTemplates ?? [], // Quick Plot templates (PR H) — .dwk v4 additive
          savedRois: ws.savedRois ?? [], mapViews: sanitizeMapViews(ws.mapViews, dsIds), mapPaintedLimits: {}, mapSector: {}, // named ROIs (RSM_CUTS_PLAN #13) — .dwk v3; and P2.8's per-dataset durable map views — .dwk v4 additive, MUST be explicit for the same cross-project-leak reason `workbooks` above is (their colour limits and slice positions are in the PREVIOUS project's units), and `dsIds` so a hand-built WorkspaceState cannot install an entry for a dataset this load does not have. `mapPaintedLimits` and dataset-scoped sector scratch are reset the same way and for the same reason (P2.8 review round 3, finding 2): transient per-dataset state plus reused ids could otherwise carry values in the previous project's units. Packed onto one line, not its own: this module is AT its store-size pin (architecture.test.ts) with zero headroom, which is also why the slice composes through store/rois.ts — see store/mapView.ts's header.
          collections: ws.collections ?? [], // saved-search Collections (PR L, L0.48/L0.49) — .dwk v4 additive
          // MAIN_PLAN #42 named sample profiles — .dwk additive. Explicit, like
          // `collections`, so a previous project's profiles never leak in.
          savedSampleProfiles: ws.savedSampleProfiles ?? [],
          projectNotes: ws.projectNotes ?? [], projectComment: ws.projectComment ?? "", resultsLog: ws.resultsLog ?? [], openNoteIds: [], // lib/projectNotes.ts: explicit, so one project's notes never leak into the next
          savedRecodeMappings: ws.savedRecodeMappings ?? [], // gap audit 5 lane J: explicit, so one project's mappings never leak into the next
          // P1.3 wave 2 (Lane B/C integration fix): `plotRecipes` was already
          // serialized by the whole-state-spread save path (workspaceIO.ts /
          // useWorkspaceAutosave.ts) but never restored here — a load silently
          // dropped every saved recipe AND, worse, left the PREVIOUS project's
          // live list in place (the same cross-project-leak class `workbooks`
          // above calls out). MUST be explicit, same reasoning.
          plotRecipes: ws.plotRecipes ?? [],
          recipeSourcesComplete: ws.recipeSourcesComplete ?? true, // stale `true` would re-certify what THIS load lost
          fitModelCarry: ws.fitModelCarry ?? [], ternaryFigures: ws.ternaryFigures ?? {}, // P2.7: THIS project's unreadable fit models, never the previous one's; plan item 21: and its ternary settings
          namedRanges: ws.namedRanges ?? [], // R4a: explicit, so one project's ranges never leak into the next
          visibleDetailsColumns: sanitizeVisibleDetailsColumns(ws.visibleDetailsColumns), // PR L slice 2 — .dwk v4 additive
          activePlotSpecId: null, // transient binding — a fresh load never resumes mid-edit
          quickFigureBuilderDatasetId: null, quickFigureBuilderSeed: null, quickFigureBuilderOverlays: null, // transient UI (like worksheetId) — never resumes on a fresh load
          separatePreview: null, // PR J transient dialog state — never resumes on a fresh load
          // L0.33: transient staging/report state — never resumes on a fresh
          // load, same class as separatePreview above (a stale row would name
          // a dataset id from the PREVIOUS project).
          reimportAllRows: null,
          reimportAllBusy: false,
          reimportAllCommitted: null,
          // P1.3 wave 2: transient preview/confirm state for a staged recipe
          // apply — never resumes on a fresh load, same as separatePreview/
          // quickFigureBuilderDatasetId above (a stale pending would confirm
          // against whatever dataset happens to share its id in the NEW project).
          pendingRecipeApplication: null,
          staleDatasets: ws.staleDatasets ?? [], // results stale when saved (lib/analysisResultFreshness.ts)
          staleFits: ws.staleFits ?? [],
          stageTab: activeDs ? nextStageTab(activeDs, s.stageTab) : s.stageTab,
          xKey: restoredView ? restoredView.xKey : null,
          yKeys: restoredView ? restoredView.yKeys : null,
          groupKey: restoredView ? restoredView.groupKey : null,
          facetKey: restoredView ? restoredView.facetKey : null,
          y2Keys: restoredView ? restoredView.y2Keys : null,
          y2Lim: restoredView ? restoredView.y2Lim : null,
          y2Scale: restoredView ? restoredView.y2Scale : null,
          y2Step: restoredView ? restoredView.y2Step : null,
          y2AxisLabel: restoredView ? restoredView.y2AxisLabel : "",
          seriesStyles: restoredView ? restoredView.seriesStyles : {},
          seriesLabels: restoredView ? restoredView.seriesLabels : {},
          errKeys: restoredView ? restoredView.errKeys : activeDs ? defaultErrKeys(activeDs.data, activeDs.columnDesignations) : {},
          seriesOrder: restoredView ? restoredView.seriesOrder : null,
          hiddenChannels: restoredView
            ? restoredView.hiddenChannels
            : activeDs
              ? bookDefaultHiddenChannels(activeDs)
              : [],
          xLim: restoredView ? restoredView.xLim : null,
          yLim: restoredView ? restoredView.yLim : null,
          xStep: restoredView ? restoredView.xStep : null,
          yStep: restoredView ? restoredView.yStep : null,
          fitOverlay: null,
          peakOverlay: null,
          baselineOverlay: null,
          peakWizardEdit: null,
          // NOT baselineAnchorEdit: the useBaseline hook owns it and re-pushes
          // (with a cleared anchor list) on dataset change — nulling it here
          // would fight that effect's cleanup ordering.
          // `composition` (#54, ephemeral) + rsmPeaks..gadgetCursorResult — the
          // SAME transient-tool clear a dataset/focus switch applies elsewhere
          // (windows.ts's `focusTransientReset`); one field list to maintain.
          ...focusTransientReset(),
          statusDanger: null, statusWarn: null, // a loaded project drops a stale failure marker (UX-Q)
          // PLOT_WORKFLOW_PLAN item 5: additive — absent on a pre-item-5 .dwk
          // sanitizes to {} (lib/workspace.ts's own undefined-input path).
          techniqueViewMemory: sanitizeTechniqueViewMemory(ws.techniqueViewMemory),
          plotWindows,
          focusedWindowId,
          windowArrangements: {}, // a replaced workspace has none of the old windows' pages (windowPages rebuilds this file's)
          // #10 item 3: viewport-clamped by parseWorkspace. skipLayout: OMIT
          // the key so `set()`'s merge leaves the layout untouched.
          ...(skipLayout ? {} : { toolWindowLayout: ws.toolWindowLayout ?? {} }),
          // WORKSPACE_LAYOUT_PLAN: the project's own dock layout, or none (a
          // project never shares another's). skipLayout drops it too: its
          // plot windows were not restored, so its placements name none.
          windowLayout: skipLayout ? null : (ws.windowLayout ?? null),
          // The rest of the PlotView cluster (item 7) — only touched when
          // restoring an actual persisted layout; the legacy/fresh path never
          // wrote these here before item 7, so they're left alone (whatever the
          // pre-load session had) exactly as before. `restoredView` is exactly
          // the VIEW_KEYS set (hydrateView) and the store is a superset, so this
          // spread writes the identical field set the group above re-lists on the
          // restore path — one place to maintain as PlotView grows, not two.
          ...(restoredView ?? {}),
          status: `loaded project — ${datasets.length} dataset${datasets.length === 1 ? "" : "s"}${migrationNotice}`,
        };
      });
      forgetPagesShown(); // the session's notes on the old windows' Origin pages: the file's windows name their own
      // The load above counted as a change; "unchanged since restored" starts here.
      set((s) => ({ restoredRevision: s.dirtyRevision }));
      adoptFitModels(ws, set, get);
      relinkLoadedGraphs(ws.datasets);
      // Gap audits 5 C / 6 K: the focused figure's saved overlays back on its
      // canvas, else its dataset's saved fit redrawn from its parameters (lazy).
      // Either chunk failing (the module, or the redraw it fetches) only
      // means no fit is put back: never an unhandled rejection.
      void loadWindowOverlays().then((m) => m.restoreOverlays(ws.windowPages)).catch(() => undefined);
      announceWorkspaceReplace();
    },
    // Reuses loadWorkspace's "replace everything" reset (clears per-dataset
    // view state, overlays, styles, folders, figures) with an empty
    // workspace, so nothing stale survives; autosave self-clears on the
    // resulting empty-datasets state.
    clearAll: () => {
      get().recordHistory("remove all");
      get().loadWorkspace({
        datasets: [],
        folders: [],
        activeId: null,
        selectedIds: [],
        expandedFolders: [],
        originFigures: [],
        originFidelity: [],
        reports: [],
        figureDocs: [],
        editableFigures: [],
      });
      get().setCurrentProject(null);
      set({ status: "removed all datasets, folders, figures, and reports" });
    },
  };
}

/** P2.7 follow-up: merge a loaded/appended project's saved fit models into
 *  the local library — lib/fitModelsProject.ts's `adoptProjectFitModels` has
 *  the rule and the one toast. Called AFTER the caller's own `set()` has put
 *  the carry in place (synchronously, so a crash or a second open in between
 *  cannot lose or misplace it); `get().fitModelCarry` is passed so the async
 *  merge writes to that carry only if no other load replaced it. Reached
 *  through the `.dwk` codec, so none of it costs eager bytes; usually already
 *  loaded, except after the browser picker's Worker parse, when this is its
 *  first fetch (a failure is toasted by the loader). */
export function adoptFitModels(ws: WorkspaceToLoad, set: SliceSet, get: SliceGet): void {
  // P2.5 box 4: the project's saved templates / transformation recipes join
  // the local library by the same rule (lib/templatesProject.ts; no carry).
  if (ws.projectTemplates?.length) void workspaceCodecOrReport("Adding the project's templates", noop).then((c) => c?.adoptProjectTemplates(ws));
  const models = ws.projectFitModels ?? [];
  if (!models.length) return;
  const expected = get().fitModelCarry;
  /** Add records the library did not take to THIS project's carry (so a save
   *  still writes them); false when a load, "remove all" or an undo replaced
   *  it meanwhile — that project must not inherit them. */
  const carry = (unstored: readonly unknown[]): boolean => {
    let kept = false;
    set((s) => {
      if (!carryGrewFrom(s.fitModelCarry, expected)) return {};
      kept = true; // Zustand runs the updater synchronously
      return { fitModelCarry: grownCarry(s.fitModelCarry, unstored) };
    });
    return kept;
  };
  // A codec that will not load (toasted by the loader) cannot merge — carry
  // the models instead: they may exist nowhere else, and a save reads only
  // the library and the carry (PR #432 review). All of them, even ones the
  // library may hold: telling which needs lib/fitmodels, which is in that
  // same unloadable chunk; the save drops a held one again.
  void workspaceCodecOrReport("Adding the project's fit models", noop).then((c) =>
    c ? c.adoptProjectFitModels(ws, carry) : void carry(models),
  );
}
const noop = (): void => {};
