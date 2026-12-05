// The symbol size of an imported Origin curve, as the curve popup shows and edits it.
//
// The canvas, the legend and the export read ONE number, `SeriesStyle.markerSize`: Origin's size already times the ratio of
// its shape (`originSymbolRatio.ts`, a circle of Origin size 10 draws at 12). The popup must not show that product (a user who
// types "10" in Origin's dialog expects "10" here) and must not keep it when the shape changes (a square would stay at 12).
// So an imported curve also keeps the number Origin's dialog shows, `originPt.symbolSize`, and this module is the one
// place that moves the two together:
//   - the size is ORIGIN-MANAGED while `markerSize` still equals the imported `originPt.markerSize` (an edit made anywhere
//     else, e.g. the Inspector, makes it the user's own number, shown and edited as typed);
//   - editing the shown number, or picking another shape, re-derives `markerSize` from the number and the shape's ratio.
// A curve saved before this (no `symbolSize`) is never managed: it keeps the number it was drawn with.
//
// Lazy: read by the curve popup only.

import { originSymbolSize } from "./originSymbolRatio";
import type { SeriesStyle } from "./types";

const MAX_SIZE = 1000;

/** Origin's own number for the curve when its size is still Origin's (validated: a saved value of another type, zero, a
 *  negative or an absurd number is not trusted), else undefined. */
export function originSymbolNumber(style: SeriesStyle): number | undefined {
  const o = style.originPt;
  const n = o?.symbolSize;
  if (typeof n !== "number" || !Number.isFinite(n) || n <= 0 || n > MAX_SIZE) return undefined;
  return o?.markerSize !== undefined && style.markerSize === o.markerSize ? n : undefined;
}

/** The number the popup's size field shows: Origin's while the size is Origin's, else the style's own `markerSize`. */
export function shownSymbolSize(style: SeriesStyle): number | undefined {
  return originSymbolNumber(style) ?? style.markerSize;
}

/** The patch for a size typed into the popup (`n` finite and positive; undefined = the field was emptied). */
export function sizeEditPatch(style: SeriesStyle, shape: string, n: number | undefined): Partial<SeriesStyle> {
  if (n === undefined) return { markerSize: undefined };
  if (originSymbolNumber(style) === undefined) return { markerSize: n };
  const drawn = originSymbolSize(shape, n);
  return { markerSize: drawn, originPt: { ...style.originPt, symbolSize: n, markerSize: drawn } };
}

/** `patch` (a shape change) plus the size the new shape draws at: Origin's number times the NEW shape's ratio while the
 *  size is Origin's; the patch unchanged otherwise (the user's own number is kept for every shape, as before). */
export function withShapeSize(style: SeriesStyle, newShape: string, patch: Partial<SeriesStyle>): Partial<SeriesStyle> {
  const n = originSymbolNumber(style);
  if (n === undefined) return patch;
  const drawn = originSymbolSize(newShape, n);
  return { ...patch, markerSize: drawn, originPt: { ...style.originPt, symbolSize: n, markerSize: drawn } };
}
