// "Fill under the curves" for a waterfall or a stack of curves (plan item 55, S91): each curve is filled down to the bottom of the plot in the
// plot's own background, so a curve in front hides those behind it, the FIRST curve in front (Origin's 2-D waterfall draws the lowest curve
// in front). Off by default (`PlotView.waterfallFill`); it applies when the view is a waterfall or a curve has its own Y offset.
// Canvas: `lib/uplotWaterfallFill.ts` paints each curve and then its fill BEHIND everything painted so far (canvas `destination-over`), which
// is back-to-front order with the series order untouched; the curve itself is painted by uPlot's own path builders. Export:
// `calc/figure_waterfall_fill.py` (override `waterfall_fill`) draws the lines and fills with falling zorder.
// A curve whose look is painted by another plugin or whose shape is not a plain line/symbol curve cannot be drawn in that order, so the
// whole view refuses (`fillRefusal`, shown beside the switch) and draws as before. A transparent export takes no fill (a background-coloured
// block on a see-through figure would be the one opaque thing on it). Pure; imports types only.

import type { FigureOverrides } from "./figureOverrides";

import type { SeriesStyle } from "./seriesStyleTypes";

/** Why ONE curve cannot be filled in this order, or null. */
export function curveFillRefusal(s: SeriesStyle | undefined): string | null {
  if (!s) return null;
  if (s.bars || s.hist || s.stack || s.float) return "bars, histograms and stacks are painted in their own order";
  if (s.vectors) return "arrow curves are painted by their own plugin";
  if (s.fill && s.fill !== "none") return "a curve with its own fill";
  if (s.step || s.connect) return "step and spline connections";
  if (s.dropLines || s.rug) return "drop lines and rug marks";
  if (s.errorBar || s.colorBy != null || s.sizeBy != null || s.doubleLine) return "error bands, colour or size by column and double lines";
  if (s.markerShape || s.markerFill || s.markerEdge || s.markerFillColor || s.markerText || s.markerEvery || s.symbolGap || s.jitterX || s.jitterY || s.lineFront) {
    return "custom symbols (shape, inside, text, every n-th, gap, jitter)";
  }
  return null;
}

/** The pieces of a view the rule reads. */
export interface FillView {
  waterfall: number;
  waterfallDx: number;
  groupKey: number | null;
  facetKey: number | null;
  stackMode: boolean;
  polarMode: boolean;
  statMode: boolean;
  exchangeXY: boolean;
  y2Keys: readonly number[] | null;
  seriesStyles: Readonly<Record<number, SeriesStyle | undefined>>;
}

/** Do the curves' own offsets rise (or stay) from curve to curve? Origin draws the LOWER curve of a stack in front (its waterfall specimen has
 *  the last curve lowest and nearest); this draws the FIRST curve in front, which is the lower one only when the offsets rise. */
export const offsetsRise = (offsets: readonly (number | undefined)[]): boolean => offsets.every((o, i) => i === 0 || (o ?? 0) >= (offsets[i - 1] ?? 0));

/** Is there anything to hide behind: a waterfall, or a curve with its own Y offset? */
export const fillHasStack = (v: Pick<FillView, "waterfall" | "waterfallDx" | "seriesStyles">): boolean =>
  v.waterfall !== 0 || v.waterfallDx !== 0 || Object.values(v.seriesStyles).some((s) => !!s?.yOffset);

/** `overrides` plus `waterfall_fill` when the view asks for the fill and every curve can take it (the export draws what the canvas draws). */
export function withFillOverride(
  overrides: FigureOverrides | undefined,
  v: FillView & { waterfallFill?: boolean },
  plotted: readonly number[],
  skip: boolean,
): FigureOverrides | undefined {
  return v.waterfallFill && !skip && fillHasStack(v) && !fillRefusal(v, plotted) ? { ...overrides, waterfall_fill: true } : overrides;
}

/** Why the fill cannot be drawn in this view (the switch says it), or null. */
export function fillRefusal(v: FillView, plotted: readonly number[]): string | null {
  if (v.groupKey !== null || v.facetKey !== null || v.stackMode || v.polarMode || v.statMode) return "a grouped, faceted, stacked, polar or statistics plot is not a plain overlay of curves";
  if (v.exchangeXY) return "X and Y are exchanged";
  if (v.y2Keys?.length) return "a second Y axis has its own painting order";
  for (const ch of plotted) {
    const why = curveFillRefusal(v.seriesStyles[ch]);
    if (why) return why;
  }
  if (!offsetsRise(plotted.map((ch) => v.seriesStyles[ch]?.yOffset))) return "a later curve lies below an earlier one, and the first curve is the one in front";
  return null;
}
