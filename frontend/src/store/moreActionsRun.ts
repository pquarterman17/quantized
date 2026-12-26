// The bodies of the slice actions that only lazy chunks call, gathered into one
// on-demand chunk (bundle diet slice 39, `plans/BUNDLE_HEADROOM.md`). Each part
// is a plain module of its own so none grows past the size ceiling; this file
// only composes them. store/moreActionsLazy.ts is the eager proxy.
import { createComputedColumnsRun, type ComputedColumnsRun } from "./computedColumnsRun";
import { createDatasetMetaRun, type DatasetMetaRun } from "./datasetMetaRun";
import { createGraphBuilderRun, type GraphBuilderRun } from "./graphBuilderRun";
import { createMapViewRun, type MapViewRun } from "./mapViewRun";
import { createPageDocumentsRun, type PageDocumentsRun } from "./pageDocumentsRun";
import { createPlotRecipesRun, type PlotRecipesRun } from "./plotRecipesRun";
import { createQuickFigureCreateRun, type QuickFigureCreateRun } from "./quickFigureCreateRun";
import { createQuickPlotActionRun, type QuickPlotActionRun } from "./quickPlotActionRun";
import { createRowStateRun, type RowStateRun } from "./rowStateRun";
import { createViewAppliersRun, type ViewAppliersRun } from "./viewAppliersRun";
import { createWorkbookTransferMoreRun, type WorkbookTransferMoreRun } from "./workbookTransferMoreRun";
import { createReportsFigureDocsRun, type ReportsFigureDocsRun } from "./reportsFigureDocsRun";
import { createWorkspaceHydrationRun, type WorkspaceHydrationRun } from "./workspaceHydrationRun";
import { createDatasetMetaLaterRun, type DatasetMetaLaterRun } from "./datasetMetaLaterRun";
import { createWorkbookTransferLaterRun, type WorkbookTransferLaterRun } from "./workbookTransferLaterRun";
import { createRecalcEngineLaterRun, type RecalcEngineLaterRun } from "./recalcEngineLaterRun";
import { createQuickPlotTemplatesLaterRun, type QuickPlotTemplatesLaterRun } from "./quickPlotTemplatesLaterRun";
import { createQuickFigureBuilderLaterRun, type QuickFigureBuilderLaterRun } from "./quickFigureBuilderLaterRun";
import { createWorkbookSeparateLaterRun, type WorkbookSeparateLaterRun } from "./workbookSeparateLaterRun";
import { createWorksheetSelectionLaterRun, type WorksheetSelectionLaterRun } from "./worksheetSelectionLaterRun";
import { createRoisLaterRun, type RoisLaterRun } from "./roisLaterRun";
import { createReportsFigureDocsLaterRun, type ReportsFigureDocsLaterRun } from "./reportsFigureDocsLaterRun";
import { createImportAppendLaterRun, type ImportAppendLaterRun } from "./importAppendLaterRun";
import type { AppState } from "./useApp";

type SliceSet = (partial: Partial<AppState> | ((s: AppState) => Partial<AppState>)) => void;
type SliceGet = () => AppState;

export type MoreActionsRun = ComputedColumnsRun &
  DatasetMetaRun &
  GraphBuilderRun &
  MapViewRun &
  PageDocumentsRun &
  PlotRecipesRun &
  QuickFigureCreateRun &
  QuickPlotActionRun &
  ReportsFigureDocsRun &
  RowStateRun &
  ViewAppliersRun &
  WorkbookTransferMoreRun &
  WorkspaceHydrationRun &
  DatasetMetaLaterRun &
  WorkbookTransferLaterRun &
  RecalcEngineLaterRun &
  QuickPlotTemplatesLaterRun &
  QuickFigureBuilderLaterRun &
  WorkbookSeparateLaterRun &
  WorksheetSelectionLaterRun &
  RoisLaterRun &
  ReportsFigureDocsLaterRun &
  ImportAppendLaterRun;

export function createMoreActionsRun(set: SliceSet, get: SliceGet): MoreActionsRun {
  return {
    ...createComputedColumnsRun(set, get),
    ...createDatasetMetaRun(set, get),
    ...createGraphBuilderRun(set, get),
    ...createMapViewRun(set, get),
    ...createPageDocumentsRun(set, get),
    ...createPlotRecipesRun(set, get),
    ...createQuickFigureCreateRun(set, get),
    ...createQuickPlotActionRun(set, get),
    ...createReportsFigureDocsRun(set, get),
    ...createRowStateRun(set, get),
    ...createViewAppliersRun(set, get),
    ...createWorkbookTransferMoreRun(set, get),
    ...createWorkspaceHydrationRun(set, get),
    ...createDatasetMetaLaterRun(set, get),
    ...createWorkbookTransferLaterRun(set, get),
    ...createRecalcEngineLaterRun(set, get),
    ...createQuickPlotTemplatesLaterRun(set, get),
    ...createQuickFigureBuilderLaterRun(set, get),
    ...createWorkbookSeparateLaterRun(set, get),
    ...createWorksheetSelectionLaterRun(set, get),
    ...createRoisLaterRun(set, get),
    ...createReportsFigureDocsLaterRun(set, get),
    ...createImportAppendLaterRun(set, get),
  };
}
