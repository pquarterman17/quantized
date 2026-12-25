// Workspace (.dwk) save/load — serialize the loaded datasets to a portable JSON document and
// parse one back, with validation. A reload otherwise loses the library (datasets live only in
// memory); this gives session persistence. Pure + testable; the App wires it to Save/Open commands (download + file picker).

import { parseFolders, pruneOrphans } from "./foldertree";
import type { OriginFidelityEntry } from "./originFidelity";
import type { OriginFigureEntry } from "./originFigures";
import type { FigureDoc } from "./figuredoc";
import { sanitizeFigureDocs } from "./figuredocSanitize";
import type { FigureDocument } from "./figureDocument";
import { parseEditableFigures } from "./workspaceEditableFigures";
import { sanitizePageDocuments, type PageDocument } from "./pageDocument";
import { droppedEntryWarnings } from "./workspaceDropped";
import { sanitizeSteps, type PipelineStep } from "./pipeline";
import { dropStaleFitSteps } from "./pipelineFitRefs";
import { sanitizeSavedPlotSpecs, type SavedPlotSpec } from "./plotspec";
import type { PlotRecipe } from "./plotRecipe";
import { sanitizeRecipes } from "./plotRecipeIO";
import { pruneDanglingWorkbookScopeTemplates, type QuickPlotTemplate } from "./quickPlotTemplates";
import { sanitizeQuickPlotTemplates } from "./quickPlotTemplatesSanitize";
import { withValidFigureLayers } from "./graphLayersSanitize";
import type { PlotWindow } from "./plotview";
import type { RoiDef } from "./roi";
import type { LibrarySelection } from "../store/libraryPanel";
import { deserializeRois } from "../store/roisCodec";
import type { MapViewMap } from "./mapView";
import { sanitizeMapViews } from "./mapViewSanitize";
import { cleanMapViews } from "./mapViewClean";
import { migrateSimsFigure, noExchange, parseWorkspaceWindows } from "./workspaceWindowsParse";
import type { WindowPageRefs, WindowPagesSource } from "./workspaceWindowPages";
import { parsePageDraft, type PageDraftFields } from "./pageDraft";
import { librarySelectionLiveIds, parseLibrarySelection, parseWorkbookLastChild } from "./workspaceLibraryPanel";
import { sanitizeTechniqueViewMemory } from "./techniqueViewMemorySanitize";
import type { TechniqueViewMemoryMap } from "./techniqueViewMemory";
import type { RecalcMode } from "./recalc";
import { sanitizeReports, type ReportEntry } from "./report";
import type { SmartFolder } from "./smartfolders";
import { sanitizeSmartFolders } from "./smartFoldersSanitize";
import { sanitizeCollections, type Collection } from "./collections";
import { sanitizeSavedSampleProfiles, type SavedSampleProfile } from "./sampleGeometry";
import { sanitizeSavedRecodeMappings, type SavedRecodeMapping } from "./recodeMappings";
import { sanitizeVisibleDetailsColumns } from "./libraryDetailsColumnsSanitize";
import type { LibraryDetailsColumnKey } from "./libraryDetailsColumns";
import { sanitizeToolWindowLayout, type ToolWindowLayout } from "./toolwindow";
import { applyWorkbookMigration, sanitizeWorkbooks, type WorkbookNode } from "./workbooks";
import { parseOriginFidelity, parseOriginFigures, stringsIn } from "./workspaceOrigin";
import { parseWorkspaceDataset } from "./workspaceDatasetParse";
import { slotFidelity } from "./workspaceSlotFidelity";
import { parseSavedWindowLayout } from "./workspaceWindowLayout";
import { sanitizeNamedRanges, type NamedRange } from "./namedRanges";
import type { LayoutMode, WindowLayoutV1 } from "./windowLayout/types";
import { legacyNullWarning, type LegacyNullTally } from "./legacyNullCells";
import { migrateLegacyMapX } from "./legacyMapX";
import { splitProjectFitModels } from "./fitModelsProject";
import type { CustomFitModel } from "./fitmodels";
import type { AnalysisTemplate } from "./template";
import { splitProjectTemplates } from "./templatesProject";
import { sanitizeTernaryFigures, type TernaryFiguresMap } from "./ternaryProject";
import { parseProjectNotes, type ProjectNotesFields } from "./projectNotes";
import type { Dataset, FolderNode } from "./types";
import type { AnalysisResult } from "./analysisResult";
import { workspaceAnalysisResults } from "./analysisResultWorkspace";
import { staleAnalysisFits } from "./analysisFitFreshness";
import { staleAnalysisOutputs } from "./analysisResultStaleLoad";

export const WORKSPACE_FORMAT = "quantized-workspace";
// v2 (project-organization plan item 2): adds the folder tree, active/selection, and folder-expansion.
// v3 (gap #5): adds the typed pipeline steps, the recalc mode, per-dataset fit specs, and reports;
// later also smart folders (org #9), the plot window layout (MULTI_PLOT_PLAN item 7), and the
// ToolWindow layout registry (GUI_INTERACTION_PLAN #10) — all additive-optional, no bump needed. v4
// (LIBRARY_WORKBOOK_UX_PLAN PR A2): adds the workbook layer confirmed by L0.1 (folder -> workbook ->
// worksheet/figure/analysis/note) — `workbooks[]` plus per-dataset `workbookId`. A v1-v3 doc has
// neither field; parseWorkspace derives them the same way it already migrates folders/pipeline/etc. —
// ONE parse path for every version (lib/workbooks.ts's `deriveWorkbooks`/`reconcileWorkbookRefs`,
// ported verbatim from PR A1) — see that call site below for the exact per-version behavior, including
// the v1 `group`-string case (deliberate — see workspace.workbooks.test.ts for the pinned test). Older
// docs still load — migrated on parse with safe defaults.
// Additive-optional per-dataset records since v4, no bump needed (absent = none): `peakTable`
// (audit P2.1; own schema `version` + sanitizer, lib/peakTable.ts) and `reflFits` (P2.2 slice 3;
// passed through verbatim, each record carrying its own schema `version` and validated on read by
// workshops/reflectivity/reflFitRecord.ts's `decodeRecord`, where an unknown version is skipped).
// Additive-optional TOP-LEVEL `customFitModels` (P2.7 follow-up, lib/fitModelsProject.ts): the
// saved fit models, written only when there are any; an older build never reads the key (this
// parser picks its fields by name), so no bump. Likewise TOP-LEVEL `analysisTemplates` (P2.5
// box 4, lib/templatesProject.ts): the saved analysis templates / transformation recipes.
export const WORKSPACE_VERSION = 4;
// v5 (P2.5, PR #431 review): written ONLY when the pipeline holds a `transform` step; every other
// save stays v4, so ordinary files still open in older builds. The reason is an older reader's
// `sanitizeSteps`, which silently DROPS a step kind it does not know — it would load the pipeline minus its
// transforms and then run the later steps on the input dataset instead of the transform's output,
// editing the source in place. A v1-v4 reader refuses v5 outright ("unsupported workspace version"), the safe failure. Content is otherwise
// identical to v4. (Templates need no bump: an older `parseTemplate` rejects the whole file on an unknown step kind.)
export const WORKSPACE_VERSION_TRANSFORM_STEPS = 5;
// v6 (release prep after 0.34.0): written ONLY when the file holds a field v0.34.0 silently drops on
// open + save (graph layers, Y3+ axes, colour gradients incl. a saved Graph Builder spec's, linked Y
// axes, live multi-dataset graphs, column comments/formats, the new axis-format options and the new
// publication (export) series styles -- the "gated" entries of lib/workspaceForwardCompat.ts). v0.34.0 accepts only v1-v5,
// so it refuses such a file instead of losing those features; a file without them stays v4/v5. Fields 0.34 carries through do not bump.
export const WORKSPACE_VERSION_NEW_FEATURES = 6;
export const WORKSPACE_VERSION_POST_038 = 7; // v7: a field v0.35-v0.38 (they accept v6) drop, lib/workspaceForwardCompat.ts NEW_SINCE_V038
export const WORKSPACE_VERSION_POST_041 = 8; // v8: a field v0.39-v0.41 (they accept v7) drop, NEW_SINCE_V041 (window layout, row styles)
export const WORKSPACE_VERSION_POST_045 = 9; // v9: a field v0.42-v0.45 (they accept v8) drop, NEW_SINCE_V045 (FROZEN: v0.46.0-rc2 reads v9)
export const WORKSPACE_VERSION_POST_046 = 10; // v10: a field v0.46.0-rc2 and earlier (rc2 accepts v9) drop, NEW_SINCE_V046 (FROZEN: v0.46.0-rc3 and v0.46.0 read v10)
export const WORKSPACE_VERSION_POST_046RC3 = 11; // v11: a field v0.46.0 and earlier (they accept v10) drop, NEW_SINCE_V046RC3 (FROZEN: v0.47.0-v0.49.0 read v11)
export const WORKSPACE_VERSION_POST_049 = 12; // v12: a field v0.49.0 and earlier (they accept v11) drop, NEW_SINCE_V049 (lib/workspaceRungSets.ts)
export const WORKSPACE_VERSION_POST_050 = 13; // v13: a field v0.50.0 (it accepts v12) drops, NEW_SINCE_V050 (lib/workspaceRungSets.ts)
/** The persistable slice of app state (input to serialize). The store's AppState
 *  is a structural superset, so `useApp.getState()` can be passed directly where
 *  this is expected; the extras are optional so a caller with only datasets can
 *  pass `{ datasets }`. `plotWindows` should already carry the FOCUSED window's
 *  live view frozen into its record (the store's `windowsForSave()` getter does
 *  this — never pass `state.plotWindows` raw, or the focused window's on-screen
 *  changes are lost). */
export interface WorkspaceState extends WindowPagesSource, ProjectNotesFields, PageDraftFields {
  datasets: Dataset[];
  folders?: FolderNode[];
  /** LIBRARY_WORKBOOK_UX_PLAN L0.1's middle hierarchy layer (folder ->
   *  workbook -> worksheet/figure/analysis/note). Membership rides on each
   *  dataset's `Dataset.workbookId`, not a child list here — see
   *  lib/workbooks.ts's `WorkbookNode` doc. Absent on a pre-v4 doc; a v4
   *  round-trip (`serializeWorkspace` below) always writes the array. */
  workbooks?: WorkbookNode[];
  activeId?: string | null;
  selectedIds?: string[];
  expandedFolders?: string[];
  originFigures?: OriginFigureEntry[];
  originFidelity?: OriginFidelityEntry[];
  smartFolders?: SmartFolder[];
  reports?: ReportEntry[];
  /** Workstream B: durable analysis catalog records. Scientific arrays and
   * recipes remain in their referenced worksheet/report authorities. */
  analysisResults?: AnalysisResult[];
  /** Session stale marks: read at save to stamp result freshness, seeded on
   *  load from it (lib/analysisResultFreshness.ts); never a key of their own. */
  staleDatasets?: string[];
  staleFits?: string[];
  macroSteps?: PipelineStep[];
  recalcMode?: RecalcMode;
  figureDocs?: FigureDoc[];
  editableFigures?: FigureDocument[];
  /** FIGURE_AUTHORING_WORKFLOW_PLAN F3.1 — persisted multi-panel pages,
   *  panels referencing `editableFigures` ids (never a flattened copy). */
  pages?: PageDocument[];
  /** Load-time compatibility notices. Never serialized back into a .dwk. */
  migrationWarnings?: string[];
  plotWindows?: PlotWindow[];
  focusedWindowId?: string | null;
  /** GUI_INTERACTION_PLAN #10 item 3 — every floating ToolWindow's persisted
   *  position/size/collapsed, keyed by its `id` prop. */
  toolWindowLayout?: Record<string, ToolWindowLayout>;
  /** GUI_INTERACTION_PLAN #11 — every named saved Graph Builder spec. */
  savedPlotSpecs?: SavedPlotSpec[];
  /** PR H — every named saved Quick Plot template (L0.14/L0.31). Additive-optional. */
  quickPlotTemplates?: QuickPlotTemplate[];
  /** PLOT_WORKFLOW_PLAN item 5 — per-technique last-used view. Additive; a
   *  caller (or a pre-item-5 .dwk) with no field loads as `{}`. */
  techniqueViewMemory?: TechniqueViewMemoryMap;
  /** RSM_CUTS_PLAN item 13 — every named saved ROI (store/rois.ts); additive-optional, not the working mapRoi/mapRuler (see store/rois.ts). */
  savedRois?: RoiDef[];
  /** Audit P2.8 — the durable 2-D map view of EACH dataset (colour limits,
   *  colour scale, colormap, H/V/segment slice definitions with their linked
   *  positions, map annotations), keyed by dataset id. Additive-optional:
   *  absent on every pre-P2.8 doc, and `serializeWorkspace` OMITS it again
   *  whenever no dataset's view was touched, so an ordinary project
   *  round-trips byte-identically (lib/mapView.ts's `isDefaultMapViews`). The
   *  FIRST P2.8 commit wrote a single `mapView` object instead; `parseWorkspace`
   *  migrates that shape into this one. */
  mapViews?: MapViewMap;
  /** Plan item 21 -- per-dataset ternary workshop settings; additive-optional, written only when non-empty (lib/ternaryProject.ts). */
  ternaryFigures?: TernaryFiguresMap;
  /** ROW_RANGE_CONTRACT R4a -- named ranges; additive-optional, written only when non-empty, gated (lib/namedRanges.ts). */
  namedRanges?: NamedRange[];
  /** PR E2 — Library tree "current" selection, L0.6 remembered child, workbook disclosure (see lib/workspaceLibraryPanel.ts). */
  librarySelection?: LibrarySelection | null;
  workbookLastChild?: Record<string, string>;
  expandedWorkbookIds?: string[];
  /** PR L (L0.48/L0.49) — saved-search/metadata-filter Collections; additive-optional, absent = none (lib/collections.ts). */
  collections?: Collection[];
  /** MAIN_PLAN #42 — explicitly saved, named sample profiles (store/sampleProfiles.ts).
   *  Additive-optional: absent = none; written only when non-empty (lib/workspaceSerialize.ts). */
  savedSampleProfiles?: SavedSampleProfile[];
  savedRecodeMappings?: SavedRecodeMapping[]; // gap audit 5 lane J — named Recode mappings; additive-optional, absent = none
  visibleDetailsColumns?: LibraryDetailsColumnKey[]; // PR L slice 2 (L0.56) — additive-optional, absent = seven-column default
  /** P1.3 — every saved PlotRecipe scoped to this workspace (project scope); additive-optional, absent = none. */
  plotRecipes?: PlotRecipe[];
  /** P3.5 — see LoadedWorkspace's doc. Present here only so `loadWorkspace`
   *  can carry a parse result through this (wider) type; NEVER serialized —
   *  `WorkspaceDoc` has no such field, and `serializeWorkspace` picks its
   *  fields explicitly, so it cannot reach a saved project. */
  recipeSourcesComplete?: boolean;
  /** P2.7 follow-up: the project's fit-model records the local library does
   *  not hold (unreadable, or refused) — written back on save after the
   *  library, which a save always reads itself (lib/fitModelsProject.ts).
   *  There is deliberately NO field here for the models to embed: a parsed
   *  file's models are `LoadedWorkspace.projectFitModels`, which
   *  `serializeWorkspace` never reads. */
  fitModelCarry?: unknown[];
  /** WORKSPACE_LAYOUT_PLAN: the dock/float layout, saved ONLY while `layoutMode` is "windows" (read, never written itself). */
  windowLayout?: WindowLayoutV1 | null;
  layoutMode?: LayoutMode;
}

/** A parsed workspace — every field populated (folder tree defaults to empty,
 *  active/selection defaulted from the datasets). Assignable to WorkspaceState. */
export interface LoadedWorkspace extends ProjectNotesFields, Pick<PageDraftFields, "pageDraft"> {
  /** Browser Open only: the picked file's name, so a later download is named after it. */
  fileName?: string;
  datasets: Dataset[];
  folders: FolderNode[];
  /** Always populated — derived (v1-v3) or sanitized+reconciled (v4). See
   *  WorkspaceState.workbooks. */
  workbooks: WorkbookNode[];
  activeId: string | null;
  selectedIds: string[];
  expandedFolders: string[];
  originFigures: OriginFigureEntry[];
  originFidelity: OriginFidelityEntry[];
  smartFolders: SmartFolder[];
  reports: ReportEntry[];
  /** Parser always populates this; optional only for the suite's hand-built
   * LoadedWorkspace fixtures, matching mapViews below. */
  analysisResults?: AnalysisResult[];
  staleDatasets?: string[];
  /** Source worksheet ids whose saved curve fits need recalculation. */
  staleFits?: string[];
  macroSteps: PipelineStep[];
  recalcMode: RecalcMode;
  figureDocs: FigureDoc[];
  editableFigures: FigureDocument[];
  pages: PageDocument[];
  /** Compatibility notices produced while parsing this workspace; transient. */
  migrationWarnings: string[];
  plotWindows: PlotWindow[];
  focusedWindowId: string | null;
  toolWindowLayout: Record<string, ToolWindowLayout>;
  savedPlotSpecs: SavedPlotSpec[];
  techniqueViewMemory: TechniqueViewMemoryMap;
  savedRois: RoiDef[];
  /** P2.8 — `parseWorkspace` ALWAYS populates this (the empty record when the
   *  doc has no field, or a malformed one). Declared optional, unlike its
   *  always-populated neighbours, only so the hand-built `LoadedWorkspace`
   *  fixtures scattered through the suite stay valid without restating a
   *  field they do not exercise. */
  mapViews?: MapViewMap;
  quickPlotTemplates: QuickPlotTemplate[]; // PR H — always populated
  /** PR E2 — see WorkspaceState's doc; always populated. */
  librarySelection: LibrarySelection | null;
  workbookLastChild: Record<string, string>;
  expandedWorkbookIds: string[];
  collections: Collection[]; // PR L — always populated
  savedSampleProfiles: SavedSampleProfile[]; // MAIN_PLAN #42 — always populated (sanitizeSavedSampleProfiles)
  savedRecodeMappings?: SavedRecodeMapping[]; // gap audit 5 lane J — parseWorkspace always populates; optional only for hand-built fixtures
  visibleDetailsColumns: LibraryDetailsColumnKey[]; // PR L slice 2 — always populated
  plotRecipes: PlotRecipe[]; // P1.3 — always populated
  /** Were `plotRecipes` and `quickPlotTemplates` read from this file WHOLE?
   *  (Saved fit models are judged by the store from `fitModelCarry` instead —
   *  store/recipeFidelity.ts's `recipeSourcesWhole` — so the carry and the
   *  verdict can never disagree after an undo.)
   *
   *  False when either field was present but not an array, or when its
   *  sanitizer dropped a record. Transient and derived — never serialized (it
   *  is absent from `WorkspaceDoc`, so it cannot round-trip into a saved
   *  project), and re-derived on every parse.
   *
   *  The Recipe Library is the consumer: it combines this with the global
   *  slot's own signal, and a false anywhere makes the collection unsafe to
   *  prune sidecar favorites/tags against. See `slotFidelity` for why the
   *  measurement happens BEFORE the dangling-scope prune. */
  recipeSourcesComplete: boolean;
  /** P2.7 follow-up: the file's readable saved fit models, merged into the
   *  local library by the store's load/append (`adoptProjectFitModels`) and
   *  NEVER serialized from here (a save reads the library), and the
   *  unreadable ones, carried. Always populated by `parseWorkspace`; optional
   *  only for the hand-built fixtures, like `mapViews`. */
  projectFitModels?: CustomFitModel[];
  fitModelCarry?: unknown[];
  /** P2.5 box 4: the file's readable saved templates, merged into the local
   *  library by the store's load/append (`adoptProjectTemplates`), never
   *  serialized from here — lib/templatesProject.ts. */
  projectTemplates?: AnalysisTemplate[];
  /** Plan item 21: the file's per-dataset ternary settings, adopted into
   *  the store on load (store/ternaryFiguresSlice.ts); not serialized from here. */
  ternaryFigures?: TernaryFiguresMap;
  /** The file's named ranges, adopted into the store on load (store/namedRanges.ts); always populated by `parseWorkspace`. */
  namedRanges?: NamedRange[];
  windowLayout?: WindowLayoutV1 | null; // WORKSPACE_LAYOUT_PLAN; parseWorkspace always populates (null = none saved)
  windowPages?: WindowPageRefs; // each window's Origin page reference, rebuilt on open (store/windowPageRestore.ts)
}

// `parseEditableFigures` lives in ./workspaceEditableFigures.ts (moved out
// under this file's size ceiling for MAIN_PLAN #42).
// `slotFidelity` (did a recipe array survive its sanitizer whole?) lives in
// ./workspaceSlotFidelity.ts (moved out under this file's size ceiling).

/** Parse a .dwk document into the full workspace state, throwing a clear error on
 *  anything malformed (bad JSON, wrong format/version, or an invalid DataStruct).
 *  v1 docs (datasets only) load with an empty folder tree (migration).
 *  `viewport` (GUI_INTERACTION_PLAN #10 item 3) is only for clamping a
 *  restored `toolWindowLayout` — defaults to the real browser window, so
 *  callers only pass it explicitly in tests.
 *
 *  `opts.projectDir` (P1.7 PR 3, Pack Project): the `.dwk`'s own directory
 *  on disk, when the caller actually has one — threaded to every dataset's
 *  `parseDatasetSource` so a packed project's bundle-relative sources
 *  (`kind: "bundle"` manifest entries) resolve to real absolute paths. Only
 *  a NATIVE open/reopen (a real file on a real disk) can supply this —
 *  `lib/openWorkspaceCommand.ts`'s native branch and
 *  `commands/recentProjectsCommands.ts`'s reopen both do. The browser-picker
 *  path (`lib/parseWorkspaceFile.ts`, off-main-thread via a Worker) has no
 *  durable path to derive a directory from — a `<input type=file>` pick
 *  never reveals one — so it never passes this, and any `kind: "bundle"`
 *  source in a workspace opened that way degrades to "no source" exactly
 *  like any other unresolvable one (`parseDatasetSource`'s documented
 *  fallback). Absent entirely for autosave/browser-download round trips,
 *  which only ever carry absolute `kind: "path"` sources in the first
 *  place. */
export function parseWorkspace(
  text: string,
  viewport?: { width: number; height: number },
  opts?: { projectDir?: string },
): LoadedWorkspace {
  let parsed: unknown;
  try {
    parsed = JSON.parse(text);
  } catch {
    throw new Error("not a valid project file (bad JSON)");
  }
  if (typeof parsed !== "object" || parsed === null) {
    throw new Error("not a project file");
  }
  const o = parsed as Record<string, unknown>;
  if (o.format !== WORKSPACE_FORMAT) {
    throw new Error("not a quantized project (.dwk) file");
  }
  if (o.version !== 1 && o.version !== 2 && o.version !== 3 && o.version !== 4 && o.version !== 5 && o.version !== 6 && o.version !== 7 && o.version !== 8 && o.version !== 9 && o.version !== 10 && o.version !== 11 && o.version !== 12 && o.version !== 13 && o.version !== 14) {
    throw new Error(`unsupported project file version: ${String(o.version)}${Number(o.version) > 14 ? " (saved by a newer release of Quantized)" : ""}`);
  }
  if (!Array.isArray(o.datasets)) {
    throw new Error("project has no datasets");
  }
  // Per-entry parse/validate lives in lib/workspaceDatasetParse.ts (moved out
  // under the MODULE_PINS ratchet — see that file's header); it throws the
  // same per-index errors this inline callback used to.
  const legacyNulls: LegacyNullTally = { cells: 0, names: [] }; // 2026-10-03 ruling, lib/legacyNullCells.ts
  const datasetsRaw = o.datasets.map((d, i) => parseWorkspaceDataset(d, i, opts?.projectDir, legacyNulls));
  const mapXWarning = migrateLegacyMapX(datasetsRaw); // pre-#532 row-index map x, lib/legacyMapX.ts

  // Folder tree (absent in v1 → empty). Prune datasets pointing at a folder that
  // didn't survive validation; clamp active/selection/expansion to live ids.
  const folders = parseFolders(o.folders);
  const datasets = pruneOrphans(folders, datasetsRaw);
  const dsIds = new Set(datasets.map((d) => d.id));
  const folderIds = new Set(folders.map((f) => f.id));
  const migrationWarnings: string[] = [];
  const selectedIds = stringsIn(o.selectedIds, dsIds);
  const activeId =
    typeof o.activeId === "string" && dsIds.has(o.activeId) ? o.activeId : (datasets[0]?.id ?? null);
  const rawExpandedFolders = stringsIn(o.expandedFolders, folderIds);
  // Workbooks (v4, LIBRARY_WORKBOOK_UX_PLAN PR A2/A3). ONE path for every
  // version: sanitize whatever `workbooks[]` the doc carries (absent on a
  // v1-v3 doc -> []), then lib/workbooks.ts's `applyWorkbookMigration`
  // repairs/derives membership for every dataset AND converts any pre-A3
  // book-surrogate folder into its replacement workbook (dropping the
  // folder, re-homing its former occupants to its parent) — see that
  // function's doc for the deterministic `wbm-N` id counter and the v1
  // group-string caveat (no folders exist yet at parse time, so such a
  // doc's derived workbooks land at the Library root — still correct, just
  // unplaced; folder promotion happens later, in the STORE's
  // `loadWorkspace` -> `migrateGroupsToFolders`).
  const workbooksSanitized = sanitizeWorkbooks(o.workbooks, folderIds, opts?.projectDir);
  const migration = applyWorkbookMigration(datasets, folders, rawExpandedFolders, workbooksSanitized);
  const workbooks = migration.workbooks;
  migrationWarnings.push(...migration.warnings);
  const originFigures = parseOriginFigures(o.originFigures, dsIds);
  const originFidelity = parseOriginFidelity(o.originFidelity, dsIds);
  const smartFolders = sanitizeSmartFolders(o.smartFolders);
  const reports = sanitizeReports(o.reports, dsIds, migrationWarnings, legacyNulls);
  const createdAt = typeof o.savedAt === "string" && o.savedAt ? o.savedAt : new Date(0).toISOString();
  const analysisResults = workspaceAnalysisResults(
    o.analysisResults, o.analysisResultCatalogVersion, datasets, createdAt, migrationWarnings,
  );
  const nullWarning = legacyNullWarning(legacyNulls);
  if (nullWarning) migrationWarnings.unshift(nullWarning); // first: the status line shows only [0]
  migrationWarnings.push(...(legacyNulls.notes ?? [])); // masks dropped by an older release's row edit (lib/maskCheck.ts)
  if (mapXWarning) migrationWarnings.push(mapXWarning);
  const macroSteps = dropStaleFitSteps(sanitizeSteps(o.pipeline), datasets);
  const recalcMode: RecalcMode =
    o.recalcMode === "manual" || o.recalcMode === "off" ? o.recalcMode : "auto";
  // Legacy Publication Preview FigureDocs stay unchanged until F2 preserves their unsupported overrides.
  const figureDocs = sanitizeFigureDocs(o.figureDocs, dsIds);
  // Graph layers are validated in full here (origin gap audit 3 #15).
  const parsedFigures = parseEditableFigures(o.editableFigures, dsIds, migrationWarnings);
  const editableFigures = parsedFigures.map((f) => migrateSimsFigure(withValidFigureLayers(f), datasets)); // lib/simsViewMigrate
  for (const [i, f] of editableFigures.entries()) {
    if (parsedFigures[i].plot.view.exchangeXY && !f.plot.view.exchangeXY) migrationWarnings.push(noExchange(`figure "${f.name}"`));
  }
  const pages = sanitizePageDocuments(o.pages);
  const { plotWindows, focusedWindowId, windowPages } = parseWorkspaceWindows(o, dsIds, originFigures, migrationWarnings, viewport, datasets);
  const toolWindowLayout = sanitizeToolWindowLayout(o.toolWindowLayout, viewport);
  const savedPlotSpecs = sanitizeSavedPlotSpecs(o.savedPlotSpecs);
  const workbookIds = new Set(workbooks.map((w) => w.id)); // PR E2 — hoisted for the H-review dangling-scope prune below
  // Kept as two steps, deliberately: `recipeSourceFidelity` below measures
  // against the SANITIZE output, never the post-prune one. Sanitizing drops a
  // record it could not read (a fidelity failure the user must be told about);
  // pruning drops a template whose workbook the user themselves deleted (a
  // decision, on a file that was read perfectly). Folding these back into one
  // expression is what made deleting a workbook announce "some recipe sources
  // could not be read completely" with nothing wrong.
  const sanitizedQuickPlotTemplates = sanitizeQuickPlotTemplates(o.quickPlotTemplates);
  const quickPlotTemplates = pruneDanglingWorkbookScopeTemplates(sanitizedQuickPlotTemplates, workbookIds);
  const techniqueViewMemory = sanitizeTechniqueViewMemory(o.techniqueViewMemory);
  // RSM_CUTS_PLAN item 13: a malformed/hand-edited entry is skipped (named in
  // migrationWarnings), never thrown — same degrade as editableFigures/plotWindows above.
  const savedRois = deserializeRois(o.savedRois, migrationWarnings);
  // P2.8: drop-malformed-never-throw, same degrade as `savedRois` right above.
  // `dsIds` is passed so an entry keyed by a dataset this load did NOT keep is
  // discarded rather than rebound onto whatever map opens next — its colour
  // limits and slice positions are in the missing map's own units. `o.mapView`
  // is the FIRST P2.8 commit's single-object shape, migrated by the sanitizer.
  const mapViews = cleanMapViews(sanitizeMapViews(o.mapViews ?? o.mapView, dsIds));
  const librarySelection = parseLibrarySelection(
    o.librarySelection,
    selectedIds,
    librarySelectionLiveIds({ folders: migration.folders, workbooks, originFigures, editableFigures, figureDocs, pages, reports, analysisResults }),
  );
  const workbookLastChild = parseWorkbookLastChild(o.workbookLastChild, workbookIds);
  const expandedWorkbookIds = stringsIn(o.expandedWorkbookIds, workbookIds);
  const collections = sanitizeCollections(o.collections);
  const plotRecipes = sanitizeRecipes(o.plotRecipes); // P1.3 — drop-malformed-never-throw, same as sanitizeQuickPlotTemplates
  // P2.7 follow-up: an unreadable embedded fit model is carried; the store
  // derives the Recipe Library's completeness from that carry.
  const fitModels = splitProjectFitModels(o.customFitModels, migrationWarnings);
  const recipeSourcesComplete =
    slotFidelity(o.plotRecipes, plotRecipes.length) &&
    slotFidelity(o.quickPlotTemplates, sanitizedQuickPlotTemplates.length);
  const read = {
    datasets,
    folders: migration.folders,
    workbooks,
    activeId,
    selectedIds,
    expandedFolders: migration.expandedFolders,
    originFigures,
    originFidelity,
    smartFolders,
    reports,
    analysisResults,
    staleDatasets: staleAnalysisOutputs(analysisResults, datasets),
    staleFits: staleAnalysisFits(analysisResults, datasets),
    macroSteps,
    recalcMode,
    figureDocs,
    editableFigures,
    pages,
    migrationWarnings,
    plotWindows,
    focusedWindowId,
    windowPages,
    pageDraft: parsePageDraft(o.pageDraft, new Set(plotWindows.map((w) => w.id)), new Set(figureDocs.map((f) => f.id)), migrationWarnings),
    toolWindowLayout,
    savedPlotSpecs,
    techniqueViewMemory,
    savedRois,
    mapViews,
    quickPlotTemplates,
    librarySelection,
    workbookLastChild,
    expandedWorkbookIds,
    collections,
    savedSampleProfiles: sanitizeSavedSampleProfiles(o.savedSampleProfiles),
    savedRecodeMappings: sanitizeSavedRecodeMappings(o.savedRecodeMappings),
    visibleDetailsColumns: sanitizeVisibleDetailsColumns(o.visibleDetailsColumns),
    plotRecipes,
    recipeSourcesComplete,
    projectFitModels: fitModels.models,
    fitModelCarry: fitModels.carry,
    projectTemplates: splitProjectTemplates(o.analysisTemplates, migrationWarnings),
    ternaryFigures: sanitizeTernaryFigures(o.ternaryFigures, dsIds),
    namedRanges: sanitizeNamedRanges(o.namedRanges, datasets, workbooks, (m) => migrationWarnings.push(m)),
    windowLayout: parseSavedWindowLayout(o.windowLayout, plotWindows, dsIds, migrationWarnings, viewport),
    ...parseProjectNotes(o, new Set(migration.folders.map((f) => f.id))),
  };
  migrationWarnings.push(...droppedEntryWarnings(o, read)); // `read` holds this array
  return read;
}

// Append-a-second-workspace ("Append Project") — `mergeWorkspace` +
// `WorkspaceMergeResult` — lives in ./workspaceMerge.ts (moved out under the
// RSM_CUTS_PLAN item 13 size ratchet: it was already fully self-contained,
// with store/workspaceIO.ts as its only external caller, so extracting it
// funds the named-ROI hook-in below without that caller needing to change).
export * from "./workspaceMerge";
// The .dwk WRITE side lives in ./workspaceSerialize.ts (size pin), re-exported
// here so every caller keeps importing it from `lib/workspace`.
export * from "./workspaceSerialize";

// The fit-model merge rides this (already loaded) codec — lib/fitModelsProject.ts.
export { adoptProjectFitModels, autosaveRestoreFitModels } from "./fitModelsProject";
export { adoptProjectTemplates } from "./templatesProject";
