// The legend's font on a Stat Stage canvas (`PlotView.legendFont`, #1276). A facet grid and a flat plot paint their
// legends (the split histogram's series, the split violin's levels, the paired directions, the lollipop's whisker
// key, the marginal's corner key) with it; with no font set the painters keep their own. The canvas painters take no options object, so the font is held for the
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

const KEY_ROW = 11;

/** The marginal corner key's `ctx.font` and its row pitch: the painters' own 9 px mono with no legend font set, else
 *  the user's size / bold / italic in the same mono face, the rows spaced to the size so a large key does not overlap. */
export function keyCtxFont(): { font: string; row: number } {
  if (!current?.size && !current?.bold && !current?.italic) return { font: "9px 'JetBrains Mono', monospace", row: KEY_ROW };
  const size = current.size ?? 9;
  return {
    font: `${current.italic ? "italic " : ""}${current.bold ? "bold " : ""}${size}px 'JetBrains Mono', monospace`,
    row: Math.max(KEY_ROW, Math.round(size * 1.25)),
  };
}
