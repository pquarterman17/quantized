// The Williamson-Hall plot for the report: the saved-result figure, built from the same in-memory result the
// "Save result" button would store, so the report's chart and the Library's are one drawing.

import { REPORT_COLOR } from "../../../lib/windowReportColors";
import { williamsonHallAnalysisResult } from "../../../lib/williamsonHallAnalysisResult";
import { williamsonHallResultFigure } from "../../../lib/williamsonHallResultFigure";
import type { WilliamsonHallRecipe } from "../../../lib/williamsonHallRecipe";
import type { WilliamsonHallResult } from "../../../lib/reductionTypes";
import type { StatisticalResultFigureDraft } from "../../../lib/statisticalResultFigures";
import type { Dataset } from "../../../lib/types";

const COLOURS = [REPORT_COLOR.data, REPORT_COLOR.fit];

export function analysisResultFigureOf(source: Dataset, recipe: WilliamsonHallRecipe, result: WilliamsonHallResult): StatisticalResultFigureDraft | null {
  const draft = williamsonHallResultFigure(williamsonHallAnalysisResult("report", source, recipe, result))[0];
  if (!draft) return null;
  const styles = Object.fromEntries(Object.entries(draft.view.seriesStyles).map(([k, st]) => [k, { ...st, color: COLOURS[Number(k)] }]));
  return { ...draft, view: { ...draft.view, seriesStyles: styles } };
}
