// The export half of the Preferences ▸ Plot "Font size" (lib/plotStylePrefs).
// Kept out of the eager modules; only the export request builder imports it.

import { PLOT_TEMPLATES, SCREEN_TICK_PX } from "./plotTemplates";

/** The export `font_size` (pt) a non-default screen font size rides as, else undefined (the style preset's own size,
 *  today's behaviour). The default style's 10 pt (calc/figure_styles.py) is already larger, against its 6 in figure,
 *  than the screen's default (2.3 % of the width against 1.7 %), so the default sends nothing; any other value scales
 *  the 10 pt in proportion to the default (16 px). Other templates carry no font on the wire. */
export function screenFontPt(template: string | undefined): number | undefined {
  const px = PLOT_TEMPLATES[0].fontSize; // the Screen template, kept in step by lib/plotStylePrefsSlot
  return (template ?? "screen") === "screen" && px !== SCREEN_TICK_PX ? (px * 10) / SCREEN_TICK_PX : undefined;
}
