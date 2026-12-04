// The Stat Stage's margins and text offsets for a given text size (item 52). The stage's own margins were drawn for
// 10 px ticks and 11 px titles; they grow with the text so a longer tick label ("-1.20e-4") never reaches the axis
// title and a caption never leaves the canvas. At the legacy sizes every number is the one it always was.

import { LEGACY_TEXT, type TextSizes } from "../../lib/niceTicks";

export const BASE_MARGIN = { left: 60, right: 20, top: 20, bottom: 48 };

/** The widest value-axis tick label the left margin is sized for, in characters ("-1.20e-4"). */
const TICK_CHARS = 7;

/** The left margin: the rotated title, then the tick labels, then the 7 px tick. */
export function leftMargin(t: TextSizes): number {
  if (t.tick === LEGACY_TEXT.tick) return BASE_MARGIN.left;
  return Math.round(t.title + 22 + TICK_CHARS * 0.6 * t.tick);
}

/** The bottom margin of a numeric X axis: tick labels, then the title under them. */
export function numericBottom(t: TextSizes): number {
  if (t.tick === LEGACY_TEXT.tick) return BASE_MARGIN.bottom;
  return Math.round(6 + t.tick + 10 + t.title + 8);
}

/** Where the rotated Y title starts (its top edge, from the canvas edge) and where the numeric X title starts below the plot. */
export const yTitleX = (t: TextSizes): number => (t.tick === LEGACY_TEXT.tick ? 14 : 6);
export const xTitleDy = (t: TextSizes): number => (t.tick === LEGACY_TEXT.tick ? 24 : 6 + t.tick + 10);
