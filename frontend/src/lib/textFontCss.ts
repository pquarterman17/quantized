// The legend's and the plot title's font as CSS, the ONE place the screen reads it (`PlotView.legendFont` / `titleFont`).
// The export reads the same field through `exportAxisTitles.axisTitleWire` (px x 0.75 = points); the two are pinned
// against each other by `tests/fixtures/wire/text_fonts.json`. Strings, so React `style` and a DOM `style` take it alike.

import type { AxisLabelStyle } from "./types";

export interface TextFontCss { fontSize?: string; fontWeight?: string; fontStyle?: string; lineHeight?: string }

/** Only what the user set: an unset part is undefined, which both React and a DOM `style` assignment leave alone
 *  (the sanitizer already kept `size` a finite number). */
export const textFontCss = (f: AxisLabelStyle | undefined): TextFontCss => ({
  fontSize: f?.size ? `${f.size}px` : undefined,
  lineHeight: f?.size ? `${titleLinePx(f.size)}px` : undefined, // the band below reserves exactly this line, so a big title cannot spill onto the plot
  fontWeight: f?.bold ? "700" : undefined,
  fontStyle: f?.italic ? "italic" : undefined,
});

/** A title line tall enough for its text: the stylesheet's 20 px (`.u-title`, plus 4 px padding) until the font outgrows it. */
const titleLinePx = (size: number): number => Math.max(20, Math.ceil(size * 1.25));

/** The px a plot's title band takes above the canvas, which uPlot does NOT count in the height it is given: the
 *  stylesheet's 24 px for the template's font, more for a larger `titleFont` so the plot shrinks to make room. */
export const titleBandPx = (f: AxisLabelStyle | undefined): number => (f?.size ? titleLinePx(f.size) : 20) + 4;
