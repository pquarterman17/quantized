// A polar plot's legend on the export wire: where it stands and its title (`polar.legend`, the vocabulary of `overrides.legend`), and its
// font and look (`text_fonts.legend`, the one every layout sends). Built from the same view the screen's legend reads, by the rules the
// X-Y plot's export uses (`figureViewOverrides`, `exportAxisTitles.textFontsWire`): a frame anchor beats a free position beats a corner,
// and "auto" is the place the polar plot has always put its legend, outside to the right of the circle. Lazy: export builders only.

import type { FigureSpec } from "./api/figures";
import { textFontsWire } from "./exportAxisTitles";
import { legendPosToLoc } from "./figureOverrides";
import type { PolarLegendView } from "./polarLegend";

type PolarWire = NonNullable<FigureSpec["polar"]>;

/** The `polar.legend` block and the request's `text_fonts` (the legend's font; the polar plot draws no title of its own). */
export function polarLegendWire(v: PolarLegendView, plotted: readonly number[]): { legend: PolarWire["legend"]; text_fonts?: FigureSpec["text_fonts"] } {
  if (!v.showLegend) return { legend: { show: false } };
  const title = v.legendTitle ? { title: v.legendTitle } : {};
  const legend: PolarWire["legend"] = v.legendFrameXY
    ? { show: true, loc: "axes", anchor: v.legendFrameXY, ...title }
    : v.legendXY
      ? { show: true, loc: "custom", anchor: v.legendXY, ...title }
      : { show: true, loc: legendPosToLoc(v.legendPos) as "auto", ...title };
  const fonts = textFontsWire({ legendFont: v.legendFont, titleFont: undefined, legendLook: v.legendLook }, plotted).text_fonts?.legend;
  return { legend, ...(fonts ? { text_fonts: { legend: fonts } } : {}) };
}
