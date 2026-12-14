// "Include zero" on a bar axis (owner decision 2026-12-13): a plain bar curve brings zero into its own Y axis's automatic range BY DEFAULT, so
// bars of 9.9 to 10.4 stand on a zero baseline instead of looking cut off. An axis can turn it off (`AxisFormat.includeZero: false`, stored only
// as that deviation); the range then keeps the earlier rule (zero only when the values spread, `zeroInView`). A typed range always wins and a
// log axis cannot show zero, so neither reads this. The export's twin is `calc/figure_bar_kinds.include_zero`; both read
// `tests/fixtures/wire/bar_zero.json` (`include_zero` cases).

import type { AxisFormat } from "./axisFormat";
import type { ResolvedExtraY } from "./multiY";
import type { SeriesStyle } from "./seriesStyleTypes";

/** The Y axes (0 = Y1, 1 = Y2, 2 = Y3 ...) whose own format turned "Include zero" off, or undefined when none did. A Y2 that follows Y's
 *  format does not follow this: it is each axis' own. */
export function zeroOffAxes(yFmt: AxisFormat | undefined, y2Fmt: AxisFormat | null | undefined, yAxes?: readonly ResolvedExtraY[]): ReadonlySet<number> | undefined {
  const off = new Set<number>();
  if (yFmt?.includeZero === false) off.add(0);
  if (y2Fmt?.includeZero === false) off.add(1);
  for (const a of yAxes ?? []) if (a.fmt.includeZero === false) off.add(a.n - 1);
  return off.size ? off : undefined;
}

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
