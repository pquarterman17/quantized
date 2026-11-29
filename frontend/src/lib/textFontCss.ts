// The legend's and the plot title's font as CSS, the ONE place the screen reads it (`PlotView.legendFont` / `titleFont`).
// The export reads the same field through `exportAxisTitles.axisTitleWire` (px x 0.75 = points); the two are pinned
// against each other by `tests/fixtures/wire/text_fonts.json`. Strings, so React `style` and a DOM `style` take it alike.

import type { AxisLabelStyle } from "./types";

export interface TextFontCss { fontSize?: string; fontWeight?: string; fontStyle?: string }

/** Only what the user set: an unset part is undefined, which both React and a DOM `style` assignment leave alone
 *  (the sanitizer already kept `size` a finite number). */
export const textFontCss = (f: AxisLabelStyle | undefined): TextFontCss => ({
  fontSize: f?.size ? `${f.size}px` : undefined,
  fontWeight: f?.bold ? "700" : undefined,
  fontStyle: f?.italic ? "italic" : undefined,
});
