// The number the symbol-size fields show for an imported Origin curve: the eager half of `originSymbolPopup.ts` (no ratio
// table here, so the Inspector card reads it without the table; the edits, which need the ratios, load that module).

import type { SeriesStyle } from "./types";

/** Origin's own number while the curve's size is still Origin's (`originPt.markerSize` still equals `markerSize`), else
 *  undefined. A saved `symbolSize` that is not a number above 0 and up to 1000 is not trusted. */
export const originSymbolNumber = (style: SeriesStyle): number | undefined => {
  const o = style.originPt;
  const n = o?.symbolSize;
  return typeof n === "number" && n > 0 && n <= 1000 && o?.markerSize === style.markerSize ? n : undefined;
};

/** What a symbol-size field shows: Origin's number while the size is Origin's, else the style's own `markerSize`. */
export const shownSymbolSize = (style: SeriesStyle): number | undefined => originSymbolNumber(style) ?? style.markerSize;
