// An Origin Stat page's decoded axis titles and value range as Stat Stage picks, for the kinds the page
// apply seeds generically (box, violin, strip, half violin, paired, ridgeline, histogram). Q-Q, CDF, Pareto and
// marginal pages keep their own seeds. Pure; `figureStatState` calls it. Lazy, like its caller.
//
//  - Titles: the decoded SHOWN text (`x_title` / `y_title`, never a template or a hidden object: the importer
//    leaves those "") replaces the stage's generic label, through `StatPicks.dist2Extra.xTitle` / `yTitle`.
//    An empty wire title proves nothing (hidden, template and undecoded all read ""), so it keeps the generic
//    label. The one proven-hidden case is a ridgeline's x title (`ridge.x_hidden`, F-243): `xTitle: ""` draws none.
//  - Range: the layer's decoded linear Y range becomes `StatPicks.valueRange`, honoured by the box and violin
//    plots only (the painters with a fixed-domain window); the other kinds have no axis-limit option and keep
//    their own range. The same guard as the bar chart's (`originBarState`): linear Y, from < to. A ridgeline takes the same
//    pair as its opt-in value window (`dist2Extra.ridgeMin` / `ridgeMax`, F-325); a reversed or log range carries nothing.
import type { StatPicks } from "./plotviewSanitize";
import { cleanDist2Extra } from "./statDist2Extra";
import type { OriginFigure } from "./originFigureTypes";
import { titleHidden } from "./originHiddenTitles";
import { BLANK_TITLE } from "./sharedAxisTitle";
import { statMarksSeed } from "./originStatMarks";
import { cleanFrameSides } from "./statFrameSides";
import type { Dataset } from "./types";

type AxisFig = Pick<OriginFigure, "tick_names" | "axis_sides" | "tick_decimals" | "x_title" | "y_title" | "x_title_hidden" | "y_title_hidden" | "y_from" | "y_to" | "y_log" | "ridge" | "stat_label_row" | "stat_label_prefix" | "stat_group_row" | "stat_header_band" | "curves" | "legend_labels" | "annotation_marks" | "stat_boxes_at_k" | "stat_group_pitch" | "stat_brackets" | "hist_bins">;

/** Stat kinds whose painter fixes its value axis to `valueRange`. */
export const RANGE_KINDS: readonly string[] = ["box", "violin"];
const TICK_KINDS: readonly string[] = ["box", "violin", "strip"];

export function statAxisSeed(fig: AxisFig, mode: string, extra: StatPicks["dist2Extra"], ds?: Dataset): Pick<StatPicks, "dist2Extra" | "valueRange"> {
  const hiddenX = mode === "ridgeline" && fig.ridge?.x_hidden === true;
  // a title Origin hides is blank (F-330): "" on a ridgeline's x (its painter reads that), else the blank title
  const blank = (axis: "x" | "y") => (titleHidden(fig, axis) ? BLANK_TITLE : undefined);
  const titles = cleanDist2Extra({
    xTitle: fig.x_title || (hiddenX || (mode === "ridgeline" && titleHidden(fig, "x")) ? "" : blank("x")),
    yTitle: fig.y_title || blank("y"),
  });
  const lo = fig.y_from;
  const hi = fig.y_to;
  const linear = !fig.y_log && Number.isFinite(lo) && Number.isFinite(hi) && lo < hi;
  const range = RANGE_KINDS.includes(mode) && linear;
  // A ridgeline's value axis is the layer's exchanged Y pair, never the X pair (the stacking axis, F-325): the same linear guard.
  // A box / violin / strip page's own tick labels: merged cells, only when the page names one per plotted column (the caller checks).
  const ticks = !TICK_KINDS.includes(mode) ? {} : {
    ...(fig.stat_label_row ? { labelRow: fig.stat_label_row, ...(fig.stat_label_prefix ? { labelPrefix: fig.stat_label_prefix } : {}) } : {}),
    ...(fig.tick_names?.x ? { tickNames: fig.tick_names.x } : {}),
    ...(fig.stat_group_row ? { groupRow: fig.stat_group_row } : {}),
    ...(fig.stat_header_band ? { headerBand: true as const } : {}),
    ...(fig.stat_group_row && fig.stat_group_pitch ? { groupPitch: fig.stat_group_pitch } : {}),
    ...(ds ? statMarksSeed(fig, ds) : {}), // the page's legend entries and stars, bound to these columns
  };
  // a one-layer histogram page's own bins (F-805): fixed bins of Origin's width from its begin, left-closed
  const bins = mode === "histogram" && fig.hist_bins ? { histFixed: { width: fig.hist_bins.width, begin: fig.hist_bins.begin, end: fig.hist_bins.end } } : {};
  const frame = cleanFrameSides(fig.axis_sides) ? { frameSides: cleanFrameSides(fig.axis_sides) } : {}; // the lines Origin draws (F-1260)
  const decimals = fig.tick_decimals ? { axisDecimals: fig.tick_decimals } : {}; // Origin's decimal places per axis (F-1262)
  const merged = { ...extra, ...titles, ...ticks, ...bins, ...frame, ...decimals, ...(mode === "ridgeline" && linear ? { ridgeMin: lo, ridgeMax: hi } : {}) };
  return {
    ...(Object.keys(merged).length ? { dist2Extra: merged } : {}),
    ...(range ? { valueRange: [lo, hi] as [number, number] } : {}),
  };
}
