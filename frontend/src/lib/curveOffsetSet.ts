// Does a curve's style hold an offset or a factor of its own (lib/curveOffsets.ts)? Tools that draw numbers in DATA coordinates (measured markers,
// point labels, the fit preview) say "not drawn" for such a curve rather than place a number where the curve is not. The popup never stores a
// factor of 1 or an offset of 0 (it clears the key), so a plain truthiness test is the whole rule.

import type { SeriesStyle } from "./seriesStyleTypes";

/** Does any style of the record hold one? (The eager callers ask this; the lazy ones ask per curve below.) */
export const anyCurveOffset = (styles: Readonly<Record<number, SeriesStyle | undefined>>): boolean =>
  Object.values(styles).some((s) => s && (s.xOffset || s.yOffset || s.xFactor || s.yFactor || s.topX));

export const hasCurveOffset = (s?: SeriesStyle): boolean => anyCurveOffset([s]);
