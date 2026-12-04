// Line transparency on the canvas (plan item 55): the stroke of a series at the style's opacity. Part of the lazy
// marks chunk (`marksImpl` re-exports it; `marksLoader.usesMarks` asks for it, so such a series is hidden until it
// has landed, never drawn opaque and then faded). The export is `calc/figure_line_alpha.py`; both accept exactly
// `validLineAlpha`.

import type uPlot from "uplot";

import { validLineAlpha } from "./lineAlpha";
import { translucent } from "./uplotFill";

/** Fade `def`'s stroke to `alpha`. Symbols keep the opaque stroke (uPlot would otherwise inherit the series'
 *  translucent one); a fill was made from the opaque colour. */
export function fadeLine(def: uPlot.Series, alpha: number, stroke: string): void {
  if (!validLineAlpha(alpha)) return;
  def.stroke = translucent(stroke, alpha * 100);
  if (def.points?.show !== false) def.points = { ...def.points, stroke: def.points?.stroke ?? stroke };
}
