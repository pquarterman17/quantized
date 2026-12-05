// Group brackets under a two-tier category axis (plan item 53, S24): each outer level gets one bracket spanning its run of slots,
// with the level's name under it, instead of the thin separators between runs. Where the bracket starts and ends is ONE rule for
// the screen (`components/Stage/statTierBrackets.ts`) and the export (`calc/figure_tier_brackets.py`), pinned by
// `tests/fixtures/wire/tier_brackets.json`. Pure.

import { wrapToWidth } from "./statLabelFit";

/** Fraction of a run's width each end of its bracket is pulled in, so neighbouring brackets never touch. */
export const BRACKET_INSET = 0.08;

/** Where each run's bracket starts and ends, in the unit of `centers` (the slot centres). A run reaches half way to each neighbouring
 *  slot; at either end of the axis it reaches half the first (last) slot spacing, or half of `pitch` for a lone slot. */
export function tierBracketSpans(centers: readonly number[], runs: readonly { first: number; last: number }[], pitch: number): [number, number][] {
  const n = centers.length;
  const lead = n > 1 ? centers[1] - centers[0] : pitch;
  const trail = n > 1 ? centers[n - 1] - centers[n - 2] : pitch;
  return runs.map(({ first, last }) => {
    const lo = first > 0 ? (centers[first - 1] + centers[first]) / 2 : centers[first] - lead / 2;
    const hi = last < n - 1 ? (centers[last] + centers[last + 1]) / 2 : centers[last] + trail / 2;
    const inset = (hi - lo) * BRACKET_INSET;
    return [lo + inset, hi - inset];
  });
}

/** The width a level's name may take under its bracket: the run's slots, less the inset at both ends. */
export const bracketNameWidth = (slots: number, pitch: number): number => slots * pitch * (1 - 2 * BRACKET_INSET);

/** A level's name as lines no wider than `width` under its bracket (at most `maxLines`): broken at word breaks, or, when a single word
 *  is wider or more lines are needed, the whole name on one line cut with an ellipsis by `cut`. Never longer than the bracket. */
export function bracketNameLines(
  text: string, width: number, measure: (t: string) => number, cut: (t: string, w: number) => string, maxLines = 3,
): string[] {
  if (measure(text) <= width) return [text];
  return wrapToWidth(text, measure, width, maxLines) ?? [cut(text, width)];
}
