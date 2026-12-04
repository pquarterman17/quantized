// The 2-D map's margins and text offsets for the text size its width gets (item 52). They grow with the text so a
// tick label, an axis title and the colour bar's numbers (which sit beside its rotated title) never overlap or leave
// the canvas. One place: `plotRect`, every overlay that calls it, the axes and the colour bar agree.
//
// A narrow window must not lose its map to the text: the map keeps at least half of the stage's width (the bands take
// at most `MAX_BAND_SHARE`). Over that, the colour bar's title goes first (the bar keeps its numbers); over it still, the
// old 10 px text and the old margins come back, which is the room the map had before item 52 (`LEGACY_MARGINS`).

import { LEGACY_TEXT, monoFont, textSizes, type TextSizes } from "../../lib/niceTicks";

export interface MapMargins {
  left: number;
  right: number;
  top: number;
  bottom: number;
  t: TextSizes;
  /** Whether the colour bar carries its rotated title. */
  barTitle: boolean;
  /** The y title's left edge, the x title's baseline under the plot, and the bar title's x from the bar's left edge. */
  yTitleX: number;
  xTitleY: number;
  barTitleX: number;
}

/** The colour bar's width, and its gap to the plot. */
export const BAR_W = 14;
const BAR_GAP = 16;
/** The bands (left + right) may take at most this share of the canvas width before the text steps down. */
export const MAX_BAND_SHARE = 0.5;
/** What the map's margins were before item 52 (10 px ticks, 11 px titles). */
const LEGACY_MARGINS: MapMargins = {
  left: 58, right: 78, top: 14, bottom: 42, t: { ...LEGACY_TEXT, legend: 10 }, barTitle: true, yTitleX: 12, xTitleY: 38, barTitleX: BAR_W + 30,
};
/** The room kept for the colour bar's numbers: five characters of the tick font. */
const barLabels = (t: TextSizes): number => Math.round(3 * t.tick);

export function mapMargins(w: number): MapMargins {
  const t = textSizes(w);
  const base = {
    left: Math.round(6 + t.title + 8 + 3 * t.tick + 7),
    top: 14,
    bottom: Math.round(6 + t.tick + 8 + t.title + 6),
    t,
    yTitleX: 6,
    xTitleY: 6 + t.tick + 8 + t.title,
    barTitleX: BAR_W + 4 + barLabels(t) + 8,
  };
  const withTitle: MapMargins = { ...base, right: BAR_GAP + BAR_W + 4 + barLabels(t) + 8 + t.title + 4, barTitle: true };
  if (withTitle.left + withTitle.right <= MAX_BAND_SHARE * w) return withTitle;
  const noTitle: MapMargins = { ...base, right: BAR_GAP + BAR_W + 4 + barLabels(t) + 4, barTitle: false };
  return noTitle.left + noTitle.right <= MAX_BAND_SHARE * w ? noTitle : LEGACY_MARGINS;
}

/** The colour bar's left edge from the right margin's edge. */
export const BAR_LEFT = BAR_GAP;
export { monoFont };
