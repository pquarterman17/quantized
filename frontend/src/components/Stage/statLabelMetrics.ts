// The Stat Stage's category-axis TEXT METRICS (P2.6 box 1 leftover): one measurer for the axis layout, the painter and the
// hit-test, so a measured label depth or a wrap-or-rotate decision is the same number in all three. The measuring itself
// lives in `lib/figureTextWidth.ts` (canvas `measureText` in the figure face); `setLabelMeasurer` pins it in the unit tests
// (count-based numbers), `statRenderAxes.fit.test.ts` injects its own.
import { figureFont } from "../../lib/figureFont";
import { estimateWidth10, setTextMeasurer, textWidth, textWidth10 } from "../../lib/figureTextWidth";

export const CHAR_W = 6; // the estimate's advance per character at 10 px, px (a conservative round-up of Arimo's digits)
export const LABEL_FONT = figureFont(10);

/** The width a label gets when nothing can measure it: one advance per code point. */
export const monospaceEstimate = estimateWidth10;

/** Replace the measurer (null restores the canvas / estimate path). */
export const setLabelMeasurer = setTextMeasurer;

/** A tick label's width at 10 px, px (see the module header). */
export const labelWidth = textWidth10;

/** One character's advance at tick size `px`, measured (the stand-in for a monospace char width). */
export const labelCharWidth = (px: number): number => textWidth("0", px);
