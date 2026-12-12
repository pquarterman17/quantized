// "Update report" for a linked fit report sheet, without the Curve Fit panel: re-run the source's saved fit through
// the existing recalculation route (store/analysisResultActions.recalculateFitAnalysisResult, one undo step), build
// the report tables from that fit, and rewrite the SAME report sheet (components/workshops/curvefit/fitReportSheetCommit.ts, the path the Fit
// report section's "Update report sheet" button takes). The worksheet export asks for this when a selected report
// is out of date and the user chose Update.

import { listFitModels } from "../lib/api/curvefit";
import { fitReport } from "../lib/api/fitReport";
import { fullFitResult } from "../lib/fitCurve";
import { fitResultOf, reportResultOf, reportUpdateBlocker } from "../lib/fitReportUpdateGate";
import { withResiduals } from "../lib/fitResiduals";
import { weightRequestFields } from "../lib/fitweights";
import type { CalcResult } from "../lib/types";
import { recalculateFitAnalysisResult } from "../store/analysisResultActions";
import { reportPrefs } from "../store/curveFitSession";
import { useApp } from "../store/useApp";
import { commitFitReportSheet } from "../components/workshops/curvefit/fitReportSheetCommit";

export type ReportUpdate = { ok: true } | { ok: false; reason: string };

const fail = (reason: string): ReportUpdate => ({ ok: false, reason });

/** Recalculate the fit behind report sheet `reportSheetId` and rewrite that sheet. Never throws. */
export async function updateFitReportSheet(reportSheetId: string): Promise<ReportUpdate> {
  const before = useApp.getState();
  const blocker = reportUpdateBlocker(before.analysisResults, before.datasets, reportSheetId);
  if (blocker) return fail(blocker);
  const report = reportResultOf(before.analysisResults, reportSheetId)!;
  const sourceId = report.sources[0]!.datasetId;
  const fitResult = fitResultOf(before.analysisResults, sourceId)!;
  try {
    let done: { fitted: CalcResult; x: number[]; y: number[]; dy: number[] | undefined } | null = null;
    const ok = await recalculateFitAnalysisResult(fitResult.id, { onFitted: (d) => { done = d; } });
    if (!ok || !done) return fail(useApp.getState().status || "the fit could not be recalculated");
    const { fitted, y, dy } = done as { fitted: CalcResult; x: number[]; y: number[]; dy: number[] | undefined };
    const live = useApp.getState();
    const source = live.datasets.find((d) => d.id === sourceId);
    const spec = source?.fitSpec;
    if (!source || !spec || spec.yKey === undefined || spec.xKey === undefined) return fail("the fit changed while it was recalculated");
    const full = withResiduals(await fullFitResult(fitted, y), y); // a lean fit leaves the residuals out; y - yFit restores them exactly
    const residuals = full.residuals as (number | null)[] | undefined;
    if (!Array.isArray(residuals)) return fail("the recalculated fit has no residuals to build the report from");
    const params = (fitted.params as number[] | undefined) ?? [];
    const w = dy ? weightRequestFields(spec.weight, dy) : {};
    const settings = report.parameters?.["settings"];
    const saved = settings && typeof settings === "object" && !Array.isArray(settings) ? (settings as Record<string, unknown>)["level"] : undefined;
    const rep = await fitReport({
      params,
      errors: (fitted.errors as (number | null)[] | undefined) ?? params.map(() => null),
      covar: (fitted.covar as number[][] | null | undefined) ?? null,
      y,
      residuals: residuals.map((v) => v ?? Number.NaN),
      n_free: Number(fitted.nFree ?? params.length),
      dy: w.dy ?? null,
      ...(w.weights ? { weights: w.weights } : {}),
      level: typeof saved === "number" ? saved : reportPrefs.level,
    });
    let paramNames: string[] = [];
    try {
      paramNames = (await listFitModels()).models.find((m) => m.name === spec.model)?.paramNames ?? [];
    } catch {
      // The report is still right with p1..pN names.
    }
    const after = useApp.getState();
    const target = after.datasets.find((d) => d.id === reportSheetId);
    const result = reportResultOf(after.analysisResults, reportSheetId);
    if (!target || !result || after.datasets.find((d) => d.id === sourceId)?.fitSpec !== spec) return fail("the report or its fit changed while it was recalculated");
    commitFitReportSheet({
      dataset: source, model: spec.model, paramNames: paramNames.length ? paramNames : params.map((_, i) => `p${i + 1}`),
      params: spec.params ?? params, yKey: spec.yKey, xKey: spec.xKey, rep, weighted: dy != null, existing: result, blocked: null,
    });
    return { ok: true };
  } catch (e) {
    return fail(e instanceof Error && e.message ? e.message : "the report could not be rebuilt");
  }
}
