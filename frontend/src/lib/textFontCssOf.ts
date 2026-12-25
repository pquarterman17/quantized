// `textFontCss`: the lazy title and figure-text drawing only (bundle diet).

import type { AxisLabelStyle } from "./types";
import { titleLinePx, type TextFontCss } from "./textFontCss";

/** Only what the user set: an unset part is undefined, which both React and a DOM `style` assignment leave alone
 *  (the sanitizer already kept `size` a finite number). */
export const textFontCss = (f: AxisLabelStyle | undefined): TextFontCss => ({
  fontSize: f?.size ? `${f.size}px` : undefined,
  lineHeight: f?.size ? `${titleLinePx(f.size)}px` : undefined, // the band below reserves exactly this line, so a big title cannot spill onto the plot
  fontWeight: f?.bold ? "700" : undefined,
  fontStyle: f?.italic ? "italic" : undefined,
});
