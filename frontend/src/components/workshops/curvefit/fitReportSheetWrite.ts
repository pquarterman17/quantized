// Writing a fit's report worksheet: the one place that does it, for both callers. The Fit report section's
// "Report sheet / Update report sheet" button (FitReportSheetAction.tsx) calls `commitFitReportSheet`; the worksheet
// export's "Update report" (commands/worksheetExportPreflight.ts) calls `updateFitReportSheet`, which re-runs the
// source's saved fit through the existing recalculation route and then commits through the same function, so the
// two can never write different sheets for the same fit. One module on purpose: the export reaches it through the
// Fit report chunk that already exists, so a new lazy chunk is not added to the eager bundle's file map. The store
// is passed in (`get`), not imported, for the same reason as the dependencies below.

import { smearingSentence } from "../../../lib/fitResolution";
import { analysisDataFingerprint } from "../../../lib/analysisResultFreshness";
import type { AnalysisResult } from "../../../lib/analysisResult";
import { listFitModels } from "../../../lib/api/curvefit";
import { fitReport, type FitReportResult } from "../../../lib/api/fitReport";
import { replaceBlockedReason } from "../../../lib/committedOutputReopen";
import { dataFingerprint } from "../../../lib/dataFingerprint";
import type { StoreGet } from "../../../lib/exportActive";
import { fullFitResult } from "../../../lib/fitCurve";
import { FIT_REPORT_PRODUCER, localDate, reportColumnProps, reportSheetData } from "../../../lib/fitReportSheet";
import { withResiduals } from "../../../lib/fitResiduals";
import { weightRequestFields } from "../../../lib/fitweights";
import type { CalcResult, Dataset } from "../../../lib/types";
import { recalculateFitAnalysisResult } from "../../../store/analysisResultActions";
import { commitAnalysisOutput } from "../../../store/analysisOutputCommit";
import { reportPrefs } from "../../../store/curveFitSession";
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
  /** What a small-angle fit was smeared by (or that it was not): written to the report's notes. */
  resolution?: string;
  /** This fit's earlier report result, replaced in place unless `blocked`. */
  existing: AnalysisResult | null;
  /** Why `existing` cannot be replaced (it was edited): a new sheet is added beside it. */
  blocked: string | null;
}

export function commitFitReportSheet(i: FitReportCommit): void {
  const { dataset, model, rep } = i;
  const d = dataset.data;
  const data = reportSheetData({
    sourceName: dataset.name, sheetName: `${model} fit report${d.labels.length > 1 ? ` (${d.labels[i.yKey] ?? "y"})` : ""}`, model, equation: equationPlain(model, i.paramNames), paramNames: i.paramNames, weighted: i.weighted, rep, ...(i.resolution ? { resolution: i.resolution } : {}),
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

export type ReportUpdate = { ok: true } | { ok: false; reason: string };

/** What an update acts on: the ids of the report's result and of its fit's result (lib/fitReportUpdateGate.ts). */
export interface ReportUpdateTarget { reportResultId: string; fitResultId: string }

const fail = (reason: string): ReportUpdate => ({ ok: false, reason });

/** Recalculate the fit behind a report sheet and rewrite that sheet. Never throws. */
export async function updateFitReportSheet(get: StoreGet, target: ReportUpdateTarget): Promise<ReportUpdate> {
  const report = get().analysisResults.find((r) => r.id === target.reportResultId);
  const sourceId = report?.sources[0]?.datasetId;
  if (!report || !sourceId) return fail("the report is no longer in the project");
  // An edited report sheet is never overwritten (the commit would add a second sheet beside it): refuse before recalculating anything.
  const edited = replaceBlockedReason(report, get().datasets.find((d) => d.id === report.outputs[0]?.datasetId));
  if (edited) return fail(`updating would add a new sheet instead of replacing this one (${edited})`);
  try {
    let done: { fitted: CalcResult; x: number[]; y: number[]; dy: number[] | undefined } | null = null;
    const ok = await recalculateFitAnalysisResult(target.fitResultId, { onFitted: (d) => { done = d; } });
    if (!ok || !done) return fail(get().status || "the fit could not be recalculated");
    const { fitted, y, dy } = done as { fitted: CalcResult; x: number[]; y: number[]; dy: number[] | undefined };
    const source = get().datasets.find((d) => d.id === sourceId);
    const spec = source?.fitSpec;
    if (!source || !spec || spec.yKey === undefined || spec.xKey === undefined) return fail("the fit changed while it was recalculated");
    const full = withResiduals(await fullFitResult(fitted, y), y); // a lean fit leaves the residuals out; y - yFit restores them exactly
    const residuals = full.residuals as (number | null)[] | undefined;
    if (!Array.isArray(residuals)) return fail("the recalculated fit has no residuals to build the report from");
    const params = (fitted.params as number[] | undefined) ?? [];
    const w = dy ? weightRequestFields(spec.weight, dy) : {};
    const settings = report.parameters?.["settings"];
    const level = settings && typeof settings === "object" && !Array.isArray(settings) ? (settings as Record<string, unknown>)["level"] : undefined;
    const rep = await fitReport({
      params,
      errors: (fitted.errors as (number | null)[] | undefined) ?? params.map(() => null),
      covar: (fitted.covar as number[][] | null | undefined) ?? null,
      y,
      residuals: residuals.map((v) => v ?? Number.NaN),
      n_free: Number(fitted.nFree ?? params.length),
      dy: w.dy ?? null,
      ...(w.weights ? { weights: w.weights } : {}),
      level: typeof level === "number" ? level : reportPrefs.level,
    });
    let paramNames: string[] = [];
    try {
      paramNames = (await listFitModels()).models.find((m) => m.name === spec.model)?.paramNames ?? [];
    } catch {
      // The report is still right with p1..pN names.
    }
    const now = get();
    const existing = now.analysisResults.find((r) => r.id === target.reportResultId);
    if (!existing || now.datasets.find((d) => d.id === sourceId)?.fitSpec !== spec) return fail("the report or its fit changed while it was recalculated");
    commitFitReportSheet({
      dataset: now.datasets.find((d) => d.id === sourceId)!, model: spec.model, paramNames: paramNames.length ? paramNames : params.map((_, i) => `p${i + 1}`),
      params: spec.params ?? params, yKey: spec.yKey, xKey: spec.xKey, rep, weighted: dy != null, existing, blocked: null,
      ...(spec.smearing ? { resolution: smearingSentence(spec.smearing.kind, spec.smearing.column) ?? undefined } : {}),
    });
    return { ok: true };
  } catch (e) {
    return fail(e instanceof Error && e.message ? e.message : "the report could not be rebuilt");
  }
}
