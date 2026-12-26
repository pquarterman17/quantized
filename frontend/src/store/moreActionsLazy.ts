// The eager half of the slice actions that only lazy chunks call (bundle diet
// slice 39): one proxy per action whose body (store/moreActionsRun.ts and the
// part modules it composes) loads when a surface that calls it first loads.
// Every caller is a lazy chunk: the worksheet, the plot context menus, the
// Library and its rename, the Figure Page workshop. A chunk that reads an
// action's result on its first call imports `store/moreActionsReady.ts` for its
// effect, so the bodies are in before it runs; a chunk that only wants the
// bodies early imports `store/moreActionsWarm.ts`. Any other call that beats
// the load waits for it and runs, in call order. A chunk that will not load
// says so in the status line and a danger toast, and later cold calls are
// refused (store/lazyActions.ts).
import { lazyActions } from "./lazyActions";
import type { MoreActionsRun } from "./moreActionsRun";
import { toast } from "./toasts";
import type { AppState } from "./useApp";

type SliceSet = (partial: Partial<AppState> | ((s: AppState) => Partial<AppState>)) => void;
type SliceGet = () => AppState;

const KEYS = [
  // datasetMeta
  "setDatasetNotes",
  "addDatasetTag",
  "removeDatasetTag",
  "setDatasetGroup",
  "setChannelRole",
  "setChannelType",
  // graphBuilder
  "savePlotSpec",
  "saveAsPlotSpec",
  "duplicatePlotSpec",
  "renamePlotSpec",
  "deletePlotSpec",
  // mapView
  "reportMapPaintedLimits",
  "clearMapPaintedLimits",
  "setMapColormap",
  "setMapLogZ",
  "setMapColorLimits",
  "setMapView3d",
  "setMapCellLabels",
  "addMapSlice",
  "removeMapSlice",
  "addMapAnnotation",
  "removeMapAnnotation",
  // pageDocuments
  "savePage",
  "savePageAs",
  "renamePageDocument",
  "duplicatePageDocument",
  "deletePageDocument",
  // plotRecipes
  "saveAsPlotRecipe",
  "deletePlotRecipe",
  "renamePlotRecipe",
  "duplicatePlotRecipe",
  "copyPlotRecipeIn",
  "applyPlotRecipe",
  "applyPlotRecipeObject",
  "confirmPendingRecipeApplication",
  "confirmPendingRecipeApplicationPartial",
  "cancelPendingRecipeApplication",
  "rebindPendingRecipePanel",
  "matchingPlotRecipes",
  "cleanMatchingPlotRecipe",
  // quickFigureCreate
  "createQuickFigureFromMapping",
  // quickPlotAction
  "quickPlotDataset",
  // rowState
  "toggleRowExcluded",
  "setRowsExcluded",
  "toggleRowSelected",
  "excludeSelectedRows",
  "keepOnlySelectedRows",
  // viewAppliers
  "applyOriginFigure",
  "facetByColumn",
  "breakAtGaps",
  // workbookTransfer
  "canPasteWorkbook",
  "duplicateWorkbook",
  // reportsFigureDocs
  "removeReport",
  "renameReport",
  "addFigureDoc",
  "removeFigureDoc",
  "renameFigureDoc",
  "duplicateFigureDoc",
  "openFigureDraft",
  "openFigureDoc",
  // computedColumns
  "addFormula",
  "updateFormula",
  // workspaceHydration
  "loadWorkspace",
  "clearAll",
  // datasetMeta
  "batchEditDatasetMetadata",
  // workbookTransfer
  "copyWorkbookToClipboard",
  // recalcEngine
  "setFitSpec",
  // quickPlotTemplates
  "renameQuickPlotTemplate",
  "deleteQuickPlotTemplate",
  // quickFigureBuilder
  "openQuickFigureBuilder",
  // workbookSeparate
  "previewSeparateWorksheets",
  // worksheetSelection
  "toggleWorksheetRowSelected",
  "setWorksheetRowSelection",
  // rois
  "saveRoi",
  "applySavedRoi",
  "removeSavedRoi",
  // reportsFigureDocs
  "addReport",
  "updateReportSheet",
  // importAppend
  "importFilesAppended",
] as const satisfies readonly (keyof MoreActionsRun)[];

let loader: ReturnType<typeof lazyActions<MoreActionsRun, (typeof KEYS)[number]>> | null = null;

/** Start loading the bodies (a no-op once loaded). */
export const warmMoreActions = (): Promise<void> => loader?.warm() ?? Promise.resolve();

/** Test-only: forget the loaded bodies so a spec can exercise the cold path. */
export const resetMoreActionsForTests = (): void => loader?.resetForTests();

/** The proxies, created once and shared by the slices that spread them. */
export function moreActions(set: SliceSet, get: SliceGet): MoreActionsRun {
  loader ??= lazyActions<MoreActionsRun, (typeof KEYS)[number]>(
    KEYS,
    () => import("./moreActionsRun").then((m) => m.createMoreActionsRun(set, get)),
    (_e, kind) => {
      const msg =
        kind === "warm"
          ? "Editing tools failed to load. Reload to try again."
          : "Editing tools failed to load; nothing was changed. Reload to try again.";
      get().setStatus(msg);
      toast(msg, "danger");
    },
  );
  return loader.actions as MoreActionsRun;
}
