// A line of an Origin figure filled BETWEEN itself and a later plot (`LineFillArea` 8 / 9, F-950, F-1361) when the figure's
// curves ride a cross-book overlay (`originOverlayFigure.buildOverlayDataset`). The two plots may come from different workbooks
// (the 4 x 4 cells of trans `sm_prediction_transition_changed` `Figure`, one book per plot), so the band names the partner by
// its overlay COLUMN: the same `fill: {vs, above, below}` the single-book apply stamps (`originFillBetween`). Where the two columns
// share rows the canvas band draws it (`uplotFill`), where they sit in different X blocks the cross-block painters do
// (`uplotCrossFill`, `calc/figure_fill_cross.py`). No data is merged or changed. Lazy: only the overlay build imports it.
//
// The target is the plot `max(offset, 1)` places after this one in the layer's plot list, named by the importer as
// `fillBetween.partner` (F-1430: the list repeats a column Origin plots twice, the curve list does not). It is only proven when the
// layer's curve list is Origin's whole plot list: a layer with a curve left out (`curve_sheet_omitted`), a row-filtered curve or a
// target that is not drawn gets NO fill (the importer's notice stays, `curve_style_fill_between.fill_between_undrawn`).
//
// A figure of SEVERAL books draws the bands of one book as well (`XPS_in_situ`: measured, peak, background, peak, background,
// background, envelope per book). F-1383 left them undrawn because the next plot of the second peak read as the envelope; Origin's
// plot list holds the background twice, COM-read plot for plot, and its picture (and the same page with the repeats removed) shows
// the fill goes to the background (F-1430).

import { fillPartner } from "./originFillBetween";
import type { OverlayBound } from "./originOverlay";
import type { OriginFigure } from "./types";

/** Set `fill` on the style of every bound curve of `figure` that is filled between plots. `cols`: curve index -> overlay column. Mutates `bound`. */
export function stampFillBetween(
  figure: Pick<OriginFigure, "curves" | "curve_sheet_omitted">,
  bound: OverlayBound[],
  cols: ReadonlyMap<number, number>,
  /** Where `bound` starts in the overlay: a right-axis layer's columns follow the main layer's, and `vs` names an overlay column. */
  first = 0,
): void {
  const curves = figure.curves ?? [];
  if (figure.curve_sheet_omitted?.length || curves.some((c) => c.rowFilter || c.xRows)) return;
  curves.forEach((curve, k) => {
    const fb = curve.fillBetween;
    const target = fb && fillPartner(curves, k, fb);
    const own = cols.get(k);
    const vs = target ? cols.get(curves.indexOf(target)) : undefined;
    if (!fb || own === undefined || vs === undefined || vs === own) return;
    const alpha = Math.round(fb.alpha * 255).toString(16).padStart(2, "0"); // the opacity rides in the colour: `#rrggbbaa`
    bound[own] = { ...bound[own], style: { ...bound[own].style, fill: { vs: vs + first, above: fb.above + alpha, below: fb.below + alpha } } };
  });
}
