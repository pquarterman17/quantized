// The half of lib/lineStyleSanitize.ts that cleans stored styles: only the lazy
// workspace and template readers call it (bundle diet).

import { validLength } from "./lineStyleSanitize";
import type { SeriesStyle } from "./seriesStyleTypes";

/** `style` without invalid line-polish values (a `.dwk` or template is untrusted input). */
export function cleanLineStyle<S extends SeriesStyle | null | undefined>(style: S): S {
  if (!style) return style;
  const out = { ...style };
  if (!validLength(out.symbolGap)) delete out.symbolGap;
  if (!validLength(out.doubleLine)) delete out.doubleLine;
  if (out.lineFront !== true) delete out.lineFront;
  // The newer keys (connect, dash, lineAlpha, doubleKind: item 55) are NOT cleaned here, to keep the eager bundle small:
  // every reader validates its own (`connectPathsOf`, `dashPattern`, `fadeLine`, `lineStyleSpec`, and the export's
  // twins), so a value this build cannot draw reads as unset on screen and in the export alike.
  return out;
}

/** Every channel's style through `cleanLineStyle`. */
export const cleanLineStyles = (styles: Record<number, SeriesStyle>): Record<number, SeriesStyle> =>
  Object.fromEntries(Object.entries(styles).map(([k, v]) => [k, cleanLineStyle(v)]));
