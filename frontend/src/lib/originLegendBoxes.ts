// A layer whose Origin file holds more than one legend box, drawn as more than one legend (F-750). The importer tells the boxes apart only where
// their texts and places are proven and no plot is named twice (`opju_legend_names.split_legend_boxes`); here each box's plots become
// the curves it lists: the first box is the plot's own legend, which leaves out the rows of the others, and each later box is a legend after
// the first (`PlotView.moreLegends`) at its own place. Anything that does not resolve (a plot with no channel, a place outside the frame) keeps the
// one merged legend: never half of it.
import type { LegendLook } from "./legendLookRead";
import type { MoreLegend } from "./moreLegends";
import type { OriginFigure } from "./originFigureTypes";

type Fig = Pick<OriginFigure, "legend_boxes" | "x_from" | "x_to" | "x_log" | "y_from" | "y_to" | "y_log" | "legend_pos">;

export function originLegendBoxes(fig: Fig, curveChannels: Record<number, number> | undefined, frameXY: (f: Fig) => [number, number] | null): { legendLook: LegendLook | undefined; moreLegends: MoreLegend[] | undefined } {
  const none = { legendLook: undefined, moreLegends: undefined };
  const boxes = fig.legend_boxes;
  if (!boxes || boxes.length < 2 || !curveChannels) return none;
  const rows = boxes.map((b) => b.plots.map((p) => curveChannels[p]).filter((c): c is number => c !== undefined));
  const at = boxes.map((b) => frameXY({ ...fig, legend_pos: b.pos }));
  if (rows.some((r) => r.length === 0) || at.slice(1).some((a) => a === null)) return none;
  const first = new Set(rows[0]);
  const hide = rows.slice(1).flat().filter((c) => !first.has(c));
  return {
    legendLook: hide.length ? { hide: [...new Set(hide)] } : undefined,
    moreLegends: boxes.slice(1).map((_, i) => ({ id: `legend${i + 1}`, at: at[i + 1]!, rows: rows[i + 1]! })),
  };
}
