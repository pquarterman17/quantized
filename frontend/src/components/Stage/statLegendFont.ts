// The legend's font on a Stat Stage canvas (`PlotView.legendFont`, #1276). A facet grid paints each panel's own
// legend (the split histogram's series, the split violin's levels, the paired directions, the lollipop's whisker
// key) with it; a flat plot is untouched. The canvas painters take no options object, so the font is held for the
// duration of ONE synchronous paint (`paintWithLegendFont`) and read back by `legendCtxFont` where a legend sets
// its `ctx.font`; nothing outside a paint ever sees it.

import type { AxisLabelStyle } from "../../lib/types";

let current: AxisLabelStyle | undefined;

/** Run one synchronous paint with `font` as the legend font (undefined: the painters' own 11 px). */
export function paintWithLegendFont<T>(font: AxisLabelStyle | undefined, paint: () => T): T {
  current = font;
  try {
    return paint();
  } finally {
    current = undefined;
  }
}

/** The `ctx.font` of a legend row: the user's size / bold / italic, else the painters' 11 px sans-serif. */
export function legendCtxFont(): string {
  return `${current?.italic ? "italic " : ""}${current?.bold ? "bold " : ""}${current?.size ?? 11}px sans-serif`;
}
