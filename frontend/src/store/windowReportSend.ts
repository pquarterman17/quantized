// "Add to report" for the analysis windows (lib/windowReport): turns the window's figure draft into a
// figure block (the SAME frozen-document path the saved-result charts use, so the block is the figure
// Export would write), lays the sheet out and adds it as a new report. Lazy only: reached from the
// button's click, never from the eager bundle.

import { createFigureDocument } from "../lib/figureDocument";
import { stemFromName } from "../lib/exportActive";
import { buildFigureSpecFromDocument } from "../lib/figureSpec";
import { figureBlockFromSpec } from "../lib/reportBlocks";
import { attachSpecPreview } from "../lib/reportFigurePreview";
import { REPORT_FIGURE_DPI } from "../lib/sendFigureToReport";
import type { StatisticalResultFigureDraft } from "../lib/statisticalResultFigures";
import type { ReportFigureBlock, ReportSheet } from "../lib/report";
import { windowReportSheet, type WindowReportInput } from "../lib/windowReport";
import { addReportWithProvenance } from "./addReportWithProvenance";
import { withDraftLook } from "./analysisResultReportFigure";
import { toast } from "./toasts";
import { useApp } from "./useApp";

/** What a window hands over: its report input without the figure block, plus the figure as a draft. */
export interface WindowReportSource extends Omit<WindowReportInput, "figure"> {
  draft: StatisticalResultFigureDraft | null;
  /** The worksheet the report is tied to (cleared if that worksheet is removed). */
  datasetId: string | null;
  figureCaption?: string;
}

export async function buildWindowReport(src: WindowReportSource): Promise<ReportSheet> {
  let figure: ReportFigureBlock | null = null;
  if (src.draft) {
    const stem = stemFromName(src.draft.name);
    const document = createFigureDocument({
      id: `report:${src.window}:${stem}`, name: src.draft.name, datasetId: null, view: src.draft.view, mark: src.draft.mark,
      errors: src.draft.errors, data: { mode: "frozen", snapshot: src.draft.data, frozenAt: new Date().toISOString() },
    });
    const s = useApp.getState();
    const spec = withDraftLook(buildFigureSpecFromDocument(document, null, stem, {
      dpi: REPORT_FIGURE_DPI, defaultTrace: s.defaultTrace, defaultLineWidth: s.defaultLineWidth, staleFits: s.staleFits,
    }), src.draft);
    figure = figureBlockFromSpec(spec, stem, src.figureCaption ?? src.draft.description);
    await attachSpecPreview(figure, spec);
  }
  return windowReportSheet({ ...src, figure });
}

/** Build the report and add it. True when it was added. */
export async function sendWindowReport(src: WindowReportSource): Promise<boolean> {
  try {
    const sheet = await buildWindowReport(src);
    addReportWithProvenance(src.title, sheet, src.datasetId);
    toast(`added to the reports: ${src.title}`, "ok");
    return true;
  } catch (e) {
    const msg = `could not add to the report: ${e instanceof Error ? e.message : "unknown error"}`;
    useApp.getState().setStatus(msg, "danger");
    toast(msg, "danger");
    return false;
  }
}
