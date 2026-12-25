// A polar plot's legend on the export wire: where it stands and its title (`polar.legend`, the vocabulary of `overrides.legend`), and its
// font and look (`text_fonts.legend`, the one every layout sends). Built from the same view the screen's legend reads, by the rules the
// X-Y plot's export uses (`figureViewOverrides`, `exportAxisTitles.textFontsWire`): a frame anchor beats a free position beats a corner,
// and "auto" is the place the polar plot has always put its legend, outside to the right of the circle. Lazy: export builders only.

import type { FigureSpec } from "./api/figures";
import { textFontsWire } from "./exportAxisTitles";
import { legendPosToLoc } from "./figureOverrides";
import { frameLegendWire, freeLegendWire } from "./legendHandWire";
import type { PlotView } from "./plotview";
import type { PolarLegendView } from "./polarLegend";

type PolarWire = NonNullable<FigureSpec["polar"]>;

/** The `polar.legend` block and the request's `text_fonts` (the legend's font and look, and the plot title's: family, colour, size, alignment, offset). */
export function polarLegendWire(v: PolarLegendView & Partial<Pick<PlotView, "titleFont" | "plotTitle">>, plotted: readonly number[]): { legend: PolarWire["legend"]; text_fonts?: FigureSpec["text_fonts"] } {
  if (!v.showLegend) {
    const only = textFontsWire({ legendFont: undefined, titleFont: v.titleFont, legendLook: undefined }, plotted, v.plotTitle).text_fonts;
    return { legend: { show: false }, ...(only?.title ? { text_fonts: { title: only.title } } : {}) };
  }
  const title = v.legendTitle ? { title: v.legendTitle } : {};
  const legend: PolarWire["legend"] = v.legendFrameXY
    ? { show: true, ...(frameLegendWire(v.legendFrameXY, true) as { loc: "axes" | "auto" }), ...title }
    : v.legendXY
      ? { show: true, ...freeLegendWire(v.legendXY), ...title }
      : { show: true, loc: legendPosToLoc(v.legendPos) as "auto", ...title };
  const fonts = textFontsWire({ legendFont: v.legendFont, titleFont: v.titleFont, legendLook: v.legendLook }, plotted, v.plotTitle).text_fonts;
  return { legend, ...(fonts ? { text_fonts: fonts } : {}) };
}
