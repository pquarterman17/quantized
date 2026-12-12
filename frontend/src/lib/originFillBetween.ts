// An imported Origin line filled BETWEEN itself and a later plot of its layer (F-950): the curve's decoded
// `fillBetween` (`io/origin_project/curve_style_fill_between.py`, `opju_fill_offset.py`) becomes the series'
// `fill: {vs, above, below}` (the colours `#rrggbbaa`), which the canvas (`uplotFill.resolveFillBands`) and the export
// (`calc/figure_fill_apply.py`) both draw. Lazy: only `originFigureSelection` imports it.
//
// The target is the plot `max(offset, 1)` places after this one in the layer (specimen: offset 2 fills to the
// third of three plots). That position is only proven when the layer's curve list is Origin's whole plot list,
// so a layer with a curve left out (`curve_sheet_omitted`), a curve of another book, or a target that is not
// drawn gets NO fill: a band against a guessed curve would be a newly visible wrong value.

import type { OriginFigure, SeriesStyle } from "./types";

/** Set `styles[channel].fill` for every curve of `figure` that is filled between plots. Mutates `styles`. */
export function applyFillBetween(
  styles: Record<number, SeriesStyle>,
  figure: Pick<OriginFigure, "curves" | "curve_sheet_omitted">,
  letters: readonly string[],
  book: string,
  drawn: readonly number[],
): void {
  const curves = figure.curves ?? [];
  if (figure.curve_sheet_omitted?.length || curves.some((c) => c.book !== book || c.rowFilter || c.xRows)) return;
  curves.forEach((curve, k) => {
    const fb = curve.fillBetween;
    if (!fb) return;
    const own = letters.indexOf(curve.y);
    const target = curves[k + Math.max(fb.offset, 1)];
    const vs = target ? letters.indexOf(target.y) : -1;
    if (own < 0 || vs < 0 || vs === own || !drawn.includes(own) || !drawn.includes(vs) || !styles[own]) return;
    const alpha = Math.round(fb.alpha * 255).toString(16).padStart(2, "0"); // the opacity rides in the colour: `#rrggbbaa`
    styles[own] = { ...styles[own], fill: { vs, above: fb.above + alpha, below: fb.below + alpha } };
  });
}
