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
import { withLook } from "./titleLook";
import type { AxisLabelStyles } from "./types";

type Axis = "x" | "y" | "y2";
type TitleFig = Pick<OriginFigure, "x_title" | "y_title" | "y2_title" | "x_title_hidden" | "y_title_hidden" | "y2_title_hidden">;

/** Whether `fig` proves its `axis` title object hidden. */
export const titleHidden = (fig: TitleFig, axis: Axis): boolean => fig[`${axis}_title_hidden`] === true;

/** The plot-state label for `axis` of the layers `figs` that share it: the first layer's decoded text, else `BLANK_TITLE`
 *  when every layer proves the title hidden, else "" (auto). */
export function axisTitleLabel(axis: Axis, ...figs: TitleFig[]): string {
  return figs[0]?.[`${axis}_title`] || (figs.length > 0 && figs.every((f) => titleHidden(f, axis)) ? BLANK_TITLE : "");
}

/** A layer's right-axis title: its own `y2_title`, else its `y_title`, else blank when the layer proves BOTH of those objects
 *  hidden. `withY2` false is the double-Y apply (the upper layer's Y axis stands on the right): it keeps its `y_title` first, and
 *  reads the SHOWN right-axis object (`y2_title`) when the left one holds no text (F-1462: cleaned_data Graph6 / Graph9, whose
 *  upper layer hides `YL` and shows `YR` "Probability of change"; 107 figures of the corpus have only a `y2_title`). */
export function rightTitleLabel(fig: TitleFig, withY2 = true): string {
  const own = withY2 ? fig.y2_title || fig.y_title : fig.y_title || fig.y2_title;
  return own || (titleHidden(fig, "y2") && titleHidden(fig, "y") ? BLANK_TITLE : "");
}

/** `styles` with the "Show title" switch (`TitleLook.hide`) set for exactly the axes whose label in `labels` is the hidden mark,
 *  and cleared for every other axis: a figure applied after another must not inherit a hidden title. The label keeps the old
 *  mark beside the switch, so release v0.46.0, which knows only the mark, hides the same titles. */
export function hiddenTitleStyles(styles: AxisLabelStyles, labels: Partial<Record<Axis, string>>): AxisLabelStyles {
  const next: AxisLabelStyles = { ...styles };
  for (const axis of ["x", "y", "y2"] as const) {
    const style = withLook(styles[axis], { hide: labels[axis] === BLANK_TITLE ? true : undefined }, axis);
    if (style) next[axis] = style;
    else delete next[axis];
  }
  return next;
}
