// "Add to report" for one saved-result chart (audit 2.4 steps 1-2): the result book's figure sections
// (Fit Y by X group means with their SD bars, histograms, PCA, ...) go straight into a report instead of
// first becoming an editable figure window the user then has to find. The chart is the SAME frozen draft
// "Create editable figure" materializes (lib/statisticalResultFigures), rendered through the ONE spec
// builder Export uses (`buildFigureSpecFromDocument`), so the block is the figure Export would write and
// carries its own copy of the data: a snapshot, labelled and recorded in `block.source` (result id, figure
// key, revision, group labels, the result's recorded settings and row scope).
//
// Identity: the result is read again after the dialog; a removed result, a result that is no longer
// current, or a figure whose saved data changed refuses with the reason and adds nothing. One undo step.

import type { AnalysisResult } from "../lib/analysisResult";
import type { FigureSpec } from "../lib/api/figures";
import { createFigureDocument } from "../lib/figureDocument";
import { buildFigureSpecFromDocument } from "../lib/figureSpec";
import { recordedRowWindow } from "../lib/inputRowRange";
import { renderSpecPreview } from "../lib/reportFigurePreview";
import { resultRevision } from "../lib/resultSnapshotStatus";
import { runCancellable } from "./pendingOpActions";
import { revisionOf, snapshotCaption, snapshotLabel, sourceRecord } from "../lib/reportFigureSource";
import type { ReportSourceRef } from "../lib/report";
import { REPORT_FIGURE_DPI, addFigureToReport, askSendToReport } from "../lib/sendFigureToReport";
import { figureBlockFromSpec, estimateJsonBytes, largeSpecNotice } from "../lib/reportBlocks";
import { statisticalResultFigureDrafts, type StatisticalResultFigureDraft } from "../lib/statisticalResultFigures";
import { stemFromName } from "../lib/exportActive";
import { statisticalFigureSource } from "./statisticalFigureSource";
import { toast } from "./toasts";
import { useApp } from "./useApp";

/** What the chart is drawn from: the frozen draft (data, view, mark, bars) and the result's freshness. */
export function resultFigureRevision(result: AnalysisResult, draft: StatisticalResultFigureDraft, freshness: string): string {
  return revisionOf({ id: result.id, key: draft.key, freshness, fp: result.sourceFingerprint ?? null, data: draft.data, view: draft.view, mark: draft.mark, errors: draft.errors ?? null });
}

function refuse(message: string): false {
  useApp.getState().setStatus(message, "warn");
  toast(message, "info");
  return false;
}

/** The two things a FROZEN document's export cannot say by itself (it has no live dataset to read category levels
 *  from, and `FigureSpec` has no field for the document's `mark`): a category X axis labelled with the group
 *  names, and bars from zero for a bar draft. Without them one-way group means print as a line over 0, 1, 2. */
export function withDraftLook(spec: FigureSpec, draft: StatisticalResultFigureDraft): FigureSpec {
  const levels = draft.view.xKey === 0 ? draft.data.cat_levels?.[0] : undefined;
  const out: FigureSpec = { ...spec, ...(levels?.length ? { x_cat: { values: levels.map((_, i) => i), labels: levels } } : {}) };
  if (draft.mark === "bar") out.series_styles = (spec.series_styles ?? (draft.view.yKeys ?? []).map(() => ({}))).map((st) => ({ ...st, bars: true }));
  return out;
}

/** Add the draft to a report as a snapshot. True only when a block was added. */
export async function sendAnalysisResultFigureToReport(
  resultId: string,
  draft: StatisticalResultFigureDraft,
  expectedTables?: AnalysisResult["tables"],
  /** The book's method line and settings (`lib/resultBook`), passed in so this chunk stays off that graph. */
  info: { method: string; settings: readonly { label: string; value: string }[] } = { method: "", settings: [] },
): Promise<boolean> {
  const s = useApp.getState;
  const gate = statisticalFigureSource(resultId, draft, expectedTables);
  if (!gate) return false;
  const before = resultFigureRevision(gate.result, draft, gate.freshness);
  const label = snapshotLabel(draft.name, new Date());
  const choice = await askSendToReport(s, label, `${gate.result.name} figures`);
  if (!choice) return false;
  // Re-read: the result can be rerun, edited or removed while the dialog is open.
  const now = statisticalFigureSource(resultId, draft);
  const current = now && statisticalResultFigureDrafts(now.result).find((d) => d.key === draft.key);
  if (!now || !current) return refuse(`Nothing was added to the report: the saved result “${gate.result.name}” changed while the dialog was open.`);
  if (resultFigureRevision(now.result, current, now.freshness) !== before) {
    return refuse(`Nothing was added to the report: the chart “${draft.name}” changed while the dialog was open.`);
  }
  const { result } = now;
  const stem = stemFromName(draft.name);
  const at = new Date();
  const document = createFigureDocument({
    id: `report:${result.id}:${draft.key}`, name: draft.name, datasetId: null, view: current.view, mark: current.mark, errors: current.errors,
    data: { mode: "frozen", snapshot: current.data, frozenAt: at.toISOString() },
  });
  const spec = withDraftLook(buildFigureSpecFromDocument(document, null, stem, { ...choice.opts, dpi: REPORT_FIGURE_DPI }), current);
  const block = figureBlockFromSpec(spec, stem, snapshotCaption(choice.caption, label));
  // The picture the report panel shows (the export still draws the spec): rendered now, once, through the export's own route.
  let image: string | undefined;
  let previewNote: string | undefined;
  try {
    const done = await runCancellable("Rendering chart preview for the report…", (signal) => renderSpecPreview(spec, signal));
    if (done?.value) image = done.value;
    else previewNote = "the preview render was cancelled";
  } catch (e) {
    previewNote = e instanceof Error && e.message ? e.message : "the preview could not be rendered";
  }
  // Re-read after the render: nothing is added for a result that moved under it.
  const after = statisticalFigureSource(resultId, draft);
  const again = after && statisticalResultFigureDrafts(after.result).find((d) => d.key === draft.key);
  if (!after || !again || resultFigureRevision(after.result, again, after.freshness) !== before) {
    return refuse(`Nothing was added to the report: the chart “${draft.name}” changed while its preview was rendering.`);
  }
  if (image) block.image = { mime: "image/png", data: image };
  const levels = current.data.cat_levels?.[0] ?? [];
  const datasetId = result.sources[0]?.datasetId ?? null;
  block.source = sourceRecord("analysis-result", result.id, result.name, before, at, {
    method: info.method || result.producer.label, settings: info.settings, figure: draft.name, mark: current.mark,
    groupLabels: levels, rowRange: recordedRowWindow(result.parameters, undefined, datasetId ?? undefined),
    resultRev: resultRevision(result), ...(previewNote ? { previewNote } : {}),
    errorBars: (current.errors ?? []).length > 0, fmt: choice.opts.fmt, style: choice.opts.style, dpi: REPORT_FIGURE_DPI,
  }, { datasetId, figureKey: draft.key });
  const refs: ReportSourceRef[] = [{ kind: "analysis-result", id: result.id, name: result.name }];
  for (const src of result.sources) refs.push({ kind: "dataset", id: src.datasetId, name: s().datasets.find((d) => d.id === src.datasetId)?.name });
  try {
    addFigureToReport(s, choice.targetId, block, stem, datasetId, choice.newReportName, refs);
  } catch (e) {
    return refuse(`Add to report failed: ${e instanceof Error ? e.message : "error"}`);
  }
  toast(`added to report: ${draft.name}`, "ok");
  const notice = largeSpecNotice(estimateJsonBytes(block.spec));
  if (notice) toast(notice, "info");
  return true;
}
