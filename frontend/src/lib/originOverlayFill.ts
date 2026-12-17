// A line of an Origin figure filled BETWEEN itself and a later plot (`LineFillArea` 8 / 9, F-950, F-1361) when the figure's
// curves ride a cross-book overlay (`originOverlayFigure.buildOverlayDataset`). The two plots may come from different workbooks
// (the 4 x 4 cells of trans `sm_prediction_transition_changed` `Figure`, one book per plot), so the band names the partner by
// its overlay COLUMN: the same `fill: {vs, above, below}` the single-book apply stamps (`originFillBetween`). Where the two columns
// share rows the canvas band draws it (`uplotFill`), where they sit in different X blocks the cross-block painters do
// (`uplotCrossFill`, `calc/figure_fill_cross.py`). No data is merged or changed. Lazy: only the overlay build imports it.
//
// The target is the plot `max(offset, 1)` places after this one in the layer, which is only proven when the layer's curve list is
// Origin's whole plot list: a layer with a curve left out (`curve_sheet_omitted`), a row-filtered curve or a target that is not
// drawn gets NO fill (the importer's notice stays, `curve_style_fill_between.fill_between_undrawn`).
//
// A figure of SEVERAL books draws only the bands whose partner is in ANOTHER book: those are the ones whose picture Origin's own
// confirms (the ten `sm_*` pages, 82 bands). The bands of one book inside a cross-book figure (`XPS_in_situ`, three books of
// measured / peak / background / peak / envelope) are NOT drawn: the picture fills the second peak down to the background, which
// the plot order read from the file does not give (the next plot is the envelope), so the target is unproven (F-1383).

import type { OverlayBound } from "./originOverlay";
import type { OriginFigure } from "./types";

/** Set `fill` on the style of every bound curve of `figure` that is filled between plots. `cols`: curve index -> overlay column. Mutates `bound`. */
export function stampFillBetween(
  figure: Pick<OriginFigure, "curves" | "curve_sheet_omitted">,
  bound: OverlayBound[],
  cols: ReadonlyMap<number, number>,
): void {
  const curves = figure.curves ?? [];
  if (figure.curve_sheet_omitted?.length || curves.some((c) => c.rowFilter || c.xRows)) return;
  const oneBook = curves.every((c) => c.book === curves[0].book);
  curves.forEach((curve, k) => {
    const fb = curve.fillBetween;
    const to = k + Math.max(fb?.offset ?? 0, 1);
    const own = cols.get(k);
    const vs = cols.get(to);
    if (!fb || own === undefined || vs === undefined || vs === own || (!oneBook && curves[to].book === curve.book)) return;
    const alpha = Math.round(fb.alpha * 255).toString(16).padStart(2, "0"); // the opacity rides in the colour: `#rrggbbaa`
    bound[own] = { ...bound[own], style: { ...bound[own].style, fill: { vs, above: fb.above + alpha, below: fb.below + alpha } } };
  });
}
