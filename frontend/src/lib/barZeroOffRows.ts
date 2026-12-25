// The Axis popup's and the plot builder's lazy questions about plain bar curves (bundle diet).

import type { SeriesStyle } from "./seriesStyleTypes";

/** A series the option governs: a plain bar curve (a stack always stands on zero, a floating column on its low end, a histogram sizes itself). */
export const zeroOptional = (s: SeriesStyle | undefined): boolean => !!s?.bars && !s.hist && !s.float && !s.stack;

/** Does a Y axis (1 = Y1, 2 = Y2, 3 = Y3 ...) carry a series the option governs? The Axis popup shows its row only then. */
export function axisHasPlainBars(
  axis: number, yKeys: readonly number[] | null, y2Keys: readonly number[] | null | undefined, yAxisOf: Readonly<Record<number, number>> | undefined,
  styles: Readonly<Record<number, SeriesStyle | undefined>> | null | undefined,
): boolean {
  const channels = yKeys ?? Object.keys(styles ?? {}).map(Number); // no explicit pick: every channel with a style
  return channels.some((k) => (y2Keys?.includes(k) ? 2 : yAxisOf?.[k] ?? 1) === axis && zeroOptional(styles?.[k]));
}
