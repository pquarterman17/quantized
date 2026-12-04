// The 2-D map's margins and text offsets for the text size its width gets (item 52). They grow with the text so a
// tick label, an axis title and the colour bar's numbers (which sit beside its rotated title) never overlap or leave
// the canvas. One place: `plotRect`, every overlay that calls it, the axes and the colour bar agree.

import { monoFont, textSizes, type TextSizes } from "../../lib/niceTicks";

export interface MapMargins {
  left: number;
  right: number;
  top: number;
  bottom: number;
  t: TextSizes;
}

/** The colour bar's width, and its gap to the plot. */
export const BAR_W = 14;
const BAR_GAP = 16;
/** The room kept for the colour bar's numbers, in tick-label widths (five characters). */
const bar_labels = (t: TextSizes): number => Math.round(3 * t.tick);

export function mapMargins(w: number): MapMargins {
  const t = textSizes(w);
  return {
    left: Math.round(6 + t.title + 8 + 3 * t.tick + 7),
    right: BAR_GAP + BAR_W + 4 + bar_labels(t) + 8 + t.title + 4,
    top: 14,
    bottom: Math.round(6 + t.tick + 8 + t.title + 6),
    t,
  };
}

/** Where the colour bar's rotated title sits, from the bar's left edge. */
export const barTitleDx = (t: TextSizes): number => BAR_W + 4 + bar_labels(t) + 8;
/** The colour bar's left edge from the right margin's edge. */
export const BAR_LEFT = BAR_GAP;
/** The x-axis title's baseline below the plot, and the y-axis title's left edge. */
export const xTitleBase = (t: TextSizes): number => 6 + t.tick + 8 + t.title;
export const yTitleLeft = 6;
export { monoFont };
