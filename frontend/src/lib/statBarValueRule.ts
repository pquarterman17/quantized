// The value on a bar of a STATISTICS bar chart (the X-Y plot's "value on the bar", `lib/barValues.ts`, on the bars of the Stat Stage). The
// text, the sizes and the four positions are the X-Y plot's; the one difference is what the label must keep clear of: the bar's error
// whisker and cap, and the "n=" caption above it. The label "beyond the end" starts over the highest of them, "inside" under the lowest,
// and the middle moves when the whisker would cross it. The export is `calc/figure_stat_bar_values.py`; `tests/fixtures/wire/stat_bar_values.json`
// pins the rule on both sides. All lengths are points, measured along the bar's value axis with the bar's own direction positive.
import { GAP_PT, PAD_PT, formatValue, type BarValueFmt, type BarValuePosition } from "./barValues";

/** One bar along its value axis, in points from the bar's base, outward (the direction of its value) positive. */
export interface BarReach {
  /** The bar's end (its value). */
  end: number;
  /** How far outward the whisker, then the "n=" caption, reach (>= end). */
  out: number;
  /** How far inward the whisker reaches (<= end, >= 0). */
  inner: number;
  /** The plot's edge in the outward direction, and the bar's width across its value axis. */
  edge: number;
  width: number;
}

/** Where the label goes: `at` points from the base, `side` +1 (extends outward), -1 (inward) or 0 (centred on `at`). Null: left out. */
export function placeStatLabel(position: BarValuePosition, bar: BarReach, along: number, across: number): { at: number; side: -1 | 0 | 1 } | null {
  const fits = along + 2 * PAD_PT <= bar.inner && across <= bar.width;
  if (position === "inside" && fits) return { at: bar.inner - GAP_PT, side: -1 };
  if (position === "foot" && fits) return { at: GAP_PT, side: 1 };
  if (position === "centre" && along + 2 * PAD_PT <= bar.end && across <= bar.width && bar.end / 2 + along / 2 + PAD_PT <= bar.inner) return { at: bar.end / 2, side: 0 };
  return bar.edge - bar.out >= along + GAP_PT ? { at: bar.out + GAP_PT, side: 1 } : null;
}

/** The digits a statistics bar's mean is written with when the user chose none: 4 significant figures (a mean of 60.9667 reads 60.97). A fixed or
 *  scientific format, or decimals the user typed, are the X-Y plot's own (`formatValue`). */
export const STAT_VALUE_DIGITS = 4;
export function statValueText(v: number, fmt: BarValueFmt, digits: number | undefined): string {
  if (fmt !== "auto" || digits !== undefined) return formatValue(v, fmt, digits);
  const text = String(Number(v.toPrecision(STAT_VALUE_DIGITS)));
  return /^-0$/.test(text) ? "0" : text;
}

/** One bar as its neighbours see it, in points from a common baseline (y up): its horizontal span and the top of everything over it (bar, whisker,
 *  "n=" caption and the value written over them). */
export interface Neighbour {
  lo: number;
  hi: number;
  top: number;
}

/** The bottom of a label spanning `lo..hi`, raised above the top (plus `GAP_PT`) of every neighbour its span meets: text that is wider than its bar
 *  stands over the taller bar beside it instead of running into it. Never lowers. */
export function liftOver(lo: number, hi: number, bottom: number, others: readonly Neighbour[]): number {
  let b = bottom;
  for (const n of others) if (n.hi > lo && n.lo < hi && n.top + GAP_PT > b) b = n.top + GAP_PT;
  return b;
}
