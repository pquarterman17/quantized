// The value on a bar of a STATISTICS bar chart (the X-Y plot's "value on the bar", `lib/barValues.ts`, on the bars of the Stat Stage). The
// text, the sizes and the four positions are the X-Y plot's; the one difference is what the label must keep clear of: the bar's error
// whisker and cap, and the "n=" caption above it. The label "beyond the end" starts over the highest of them, "inside" under the lowest,
// and the middle moves when the whisker would cross it. The export is `calc/figure_stat_bar_values.py`; `tests/fixtures/wire/stat_bar_values.json`
// pins the rule on both sides. All lengths are points, measured along the bar's value axis with the bar's own direction positive.
import { GAP_PT, PAD_PT, type BarValuePosition } from "./barValues";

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
