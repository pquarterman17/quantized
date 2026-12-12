// Writing (or updating in place) a fit's report worksheet. One implementation for both callers: the Fit report
// section's "Report sheet / Update report sheet" button (FitReportSheetAction.tsx) and the worksheet export's
// "Update report" (fitReportSheetUpdate.ts), so the two can never write different sheets for the same fit.

import { analysisDataFingerprint } from "../../../lib/analysisResultFreshness";
import type { AnalysisResult } from "../../../lib/analysisResult";
import type { FitReportResult } from "../../../lib/api/fitReport";
import { dataFingerprint } from "../../../lib/dataFingerprint";
import { FIT_REPORT_PRODUCER, localDate, reportColumnProps, reportSheetData } from "../../../lib/fitReportSheet";
import type { Dataset } from "../../../lib/types";
import { commitAnalysisOutput } from "../../../store/analysisOutputCommit";
import { equationPlain } from "./fitEquationText";

export interface FitReportCommit {
  /** The fitted worksheet. */
  dataset: Dataset;
  model: string;
  paramNames: readonly string[];
  /** The fitted parameters, recorded as the report's stamp (what "was the fit recalculated since?" compares). */
  params: number[];
  yKey: number;
  /** The fit's X channel (null = the worksheet's X column). */
  xKey: number | null;
  rep: FitReportResult;
  weighted: boolean;
  /** This fit's earlier report result, replaced in place unless `blocked`. */
  existing: AnalysisResult | null;
  /** Why `existing` cannot be replaced (it was edited): a new sheet is added beside it. */
  blocked: string | null;
}

export function commitFitReportSheet(i: FitReportCommit): void {
  const { dataset, model, rep } = i;
  const d = dataset.data;
  const data = reportSheetData({
    sourceName: dataset.name, sheetName: `${model} fit report${d.labels.length > 1 ? ` (${d.labels[i.yKey] ?? "y"})` : ""}`, model, equation: equationPlain(model, i.paramNames), paramNames: i.paramNames, weighted: i.weighted, rep,
    xName: i.xKey == null ? String(d.metadata?.["x_column_name"] || "x") : (d.labels[i.xKey] ?? "x"),
    yName: d.labels[i.yKey] ?? "y",
    date: localDate(),
  });
  const replace = i.existing && !i.blocked ? i.existing.id : null;
  commitAnalysisOutput({
    producer: FIT_REPORT_PRODUCER,
    sourceId: dataset.id,
    computedOn: analysisDataFingerprint(dataset),
    settings: { model, yKey: i.yKey, params: i.params, level: rep.level, output: dataFingerprint(data) },
    output: () => ({
      name: `${dataset.name} — ${model} fit report`,
      data,
      // Read only as a whole (cells still copy and export); Columns > Unprotect sheet lifts it.
      patch: { protectedSheet: true, columnProps: reportColumnProps(data), ...(dataset.workbookId ? { workbookId: dataset.workbookId } : {}), ...(dataset.folderId ? { folderId: dataset.folderId } : {}) },
    }),
    quiet: true,
    ...(replace ? { replace } : {}),
    status: replace ? `updated the report sheet of ${dataset.name}` : `added the report sheet "${dataset.name} — ${model} fit report" to the Library (Undo removes)${i.blocked ? "; the earlier report sheet was edited, so it was kept" : ""}`,
  });
}
