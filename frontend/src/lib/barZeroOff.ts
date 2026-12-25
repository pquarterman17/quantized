// "Include zero" on a bar axis (owner decision 2026-12-13): a plain bar curve brings zero into its own Y axis's automatic range BY DEFAULT, so
// bars of 9.9 to 10.4 stand on a zero baseline instead of looking cut off. An axis can turn it off (`AxisFormat.includeZero: false`, stored only
// as that deviation); the range then keeps the earlier rule (zero only when the values spread, `zeroInView`). A typed range always wins and a
// log axis cannot show zero, so neither reads this. The export's twin is `calc/figure_bar_kinds.include_zero`; both read
// `tests/fixtures/wire/bar_zero.json` (`include_zero` cases).

import type { AxisFormat } from "./axisFormat";
import type { ResolvedExtraY } from "./multiY";

/** The Y axes (0 = Y1, 1 = Y2, 2 = Y3 ...) whose own format turned "Include zero" off, or undefined when none did. A Y2 that follows Y's
 *  format does not follow this: it is each axis' own. */
export function zeroOffAxes(yFmt: AxisFormat | undefined, y2Fmt: AxisFormat | null | undefined, yAxes?: readonly ResolvedExtraY[]): ReadonlySet<number> | undefined {
  const off = new Set<number>();
  if (yFmt?.includeZero === false) off.add(0);
  if (y2Fmt?.includeZero === false) off.add(1);
  for (const a of yAxes ?? []) if (a.fmt.includeZero === false) off.add(a.n - 1);
  return off.size ? off : undefined;
}

// `zeroOptional`, `axisHasPlainBars` live in ./barZeroOffRows.ts: no eager module uses them.
export * from "./barZeroOffRows";
