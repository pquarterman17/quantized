// An imported Origin Pareto page (io/origin_project/opju_pareto.py, `plotType` "pareto") as the Stat Stage's
// Pareto mode: the Text column the curve names is the category, the curve's Y (Origin's sorted counts) is summed
// per category, and the Count / Percent / Cum % table is on only when the importer proved Origin's own table
// holds the mode's cells (`pareto_table`). Pure; `figureStatState` calls it.
import type { StatPicks } from "./plotviewSanitize";
import { statColRefs } from "./statPicks";
import type { OriginFigure } from "./originFigureTypes";
import type { Dataset, OriginCurve } from "./types";
import { originBarLabelFields } from "./originBarLabels";

export function paretoStatState(
  curve: OriginCurve,
  ds: Dataset,
  letters: readonly string[],
  fig: Pick<OriginFigure, "pareto_table" | "pareto_right_title" | "pareto_bar_color" | "pareto_line_color" | "pareto_line_dash" | "pareto_centre_line" | "pareto_keep_order" | "pareto_right_max" | "curves" | "text_pt">,
): { statMode?: true; statPicks?: StatPicks } {
  const meta = (ds.data.metadata ?? {}) as Record<string, unknown>;
  const value = letters.indexOf(curve.y);
  const text = meta.origin_text_columns;
  if (value < 0 || curve.book !== String(meta.origin_book ?? "") || !text || typeof text !== "object" || !(curve.x in text)) return {};
  // The category is a text column, offered after the real channels (`withTextGroupChannels`): saved by label,
  // which is what `findStatCol` trusts when the index differs.
  const cols = { ...statColRefs(ds, { group: null, group2: null, value, facet: null, color: null }), group: [ds.data.labels.length, curve.x] as [number, string] };
  const label = originBarLabelFields(curve, fig); // F-1470: the labels Origin drew on the bars
  const extra = {
    ...(label.barValueOrigin ? { paretoBarValue: label.barValueOrigin, ...(label.barValueColor ? { paretoBarValueColor: label.barValueColor } : {}) } : {}),
    ...(fig.pareto_right_title ? { paretoRightTitle: fig.pareto_right_title } : {}),
    ...(fig.pareto_bar_color ? { paretoBarColor: fig.pareto_bar_color } : {}),
    ...(fig.pareto_line_color ? { paretoLineColor: fig.pareto_line_color } : {}),
    ...(fig.pareto_line_dash ? { paretoLineDash: fig.pareto_line_dash } : {}),
    ...(fig.pareto_centre_line ? { paretoCentreLine: true as const } : {}),
    ...(fig.pareto_keep_order ? { paretoKeepOrder: true as const } : {}),
    ...(fig.pareto_right_max ? { paretoRightMax: fig.pareto_right_max } : {}),
  };
  return { statMode: true, statPicks: { mode: "pareto", paretoSum: true, paretoTable: fig.pareto_table === true, cols, ...(Object.keys(extra).length ? { dist2Extra: extra } : {}) } };
}
