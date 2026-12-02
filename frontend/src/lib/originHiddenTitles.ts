// An axis title Origin HIDES must not be drawn as a column name (F-330 to F-334).
//
// The importer says, per layer and axis, that a title object is PROVEN hidden (`x_title_hidden` / `y_title_hidden` /
// `y2_title_hidden`: Origin's own `show` = 0, read from the object's flag). Such a layer has no title text, and the plot
// used to fill the gap with a label made from the column names; Origin draws nothing there. This turns that proof
// into the label the plot state keeps: `BLANK_TITLE` (draws no title, on screen and in export) for a proven-hidden axis,
// "" (the data-derived label, as before) for everything unproven: an undecoded title, a SHOWN placeholder (`%(?X)`,
// which Origin expands to the column label, so today's label is right), a layer with no flag.
//
// A layer overlaid on another (a right axis, a shared frame) often hides its titles because the other layer shows
// them, so a title shared by several layers is blank only when EVERY layer proves it hidden.
//
// LAZY: imported by the Origin apply bodies only (`store/originApplyRun.ts`, `lib/originSpatialPanels.ts`,
// `lib/originStatAxes.ts`). The label itself is read by `lib/sharedAxisTitle.isBlankTitle`.

import type { OriginFigure } from "./originFigureTypes";
import { BLANK_TITLE } from "./sharedAxisTitle";

type Axis = "x" | "y" | "y2";
type TitleFig = Pick<OriginFigure, "x_title" | "y_title" | "y2_title" | "x_title_hidden" | "y_title_hidden" | "y2_title_hidden">;

/** Whether `fig` proves its `axis` title object hidden. */
export const titleHidden = (fig: TitleFig, axis: Axis): boolean => fig[`${axis}_title_hidden`] === true;

/** The plot-state label for `axis` of the layers `figs` that share it: the first layer's decoded text, else `BLANK_TITLE`
 *  when every layer proves the title hidden, else "" (auto). */
export function axisTitleLabel(axis: Axis, ...figs: TitleFig[]): string {
  return figs[0]?.[`${axis}_title`] || (figs.length > 0 && figs.every((f) => titleHidden(f, axis)) ? BLANK_TITLE : "");
}

/** A layer's right-axis title: its own `y2_title` (unless `withY2` is false: the double-Y apply reads `y_title` alone),
 *  else its `y_title`, else blank when the layer proves BOTH of those objects hidden. */
export function rightTitleLabel(fig: TitleFig, withY2 = true): string {
  return (withY2 && fig.y2_title) || fig.y_title || (titleHidden(fig, "y2") && titleHidden(fig, "y") ? BLANK_TITLE : "");
}
