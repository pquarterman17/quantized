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

/** `text` cut in the MIDDLE with an ellipsis until `measure` says it fits `width` (one character of the head at least), so names that differ
 *  only at their end stay different. */
export function cutName(text: string, width: number, measure: (t: string) => number): string {
  const cps = Array.from(text);
  if (measure(text) <= width) return text;
  for (let keep = cps.length - 1; keep >= 1; keep--) {
    const head = cps.slice(0, Math.ceil(keep / 2)).join("");
    const tail = cps.slice(cps.length - Math.floor(keep / 2)).join("");
    const cut = `${head}\u2026${keep > 1 ? tail : ""}`;
    if (measure(cut) <= width) return cut;
  }
  return "\u2026";
}

/** Longest a turned name is drawn, in characters of the tick font; longer names are cut in the middle. */
export const TURNED_MAX_CHARS = 14;

/** The names under a row of brackets. Each name is broken at word breaks into at most `maxLines` lines no wider than its bracket
 *  (`widths[i]`); when any name cannot be (a word wider than its bracket, or too many lines), ALL names are turned to read upward
 *  under their brackets instead, whole (cut in the middle past `TURNED_MAX_CHARS`), because a cut that makes two names equal loses
 *  both. When even a turned line (`lineH`) is wider than the narrowest bracket, no name is drawn (`[""]`): text that cannot stand
 *  without touching its neighbour is left out, the axis title names the columns. Twin: `calc/figure_tier_brackets.bracket_names`. */
export function bracketNames(
  texts: readonly string[], widths: readonly number[], measure: (t: string) => number, lineH: number, maxLines = 3,
): { lines: string[][]; turned: boolean } {
  const wrapped = texts.map((t, i) => (measure(t) <= widths[i] ? [t] : wrapToWidth(t, measure, widths[i], maxLines)));
  if (wrapped.every((l) => l !== null)) return { lines: wrapped as string[][], turned: false };
  if (lineH > Math.min(...widths)) return { lines: texts.map(() => [""]), turned: false };
  const room = TURNED_MAX_CHARS * measure("0");
  return { lines: texts.map((t) => [cutName(t, room, measure)]), turned: true };
}

/** The repeated "column = " that every level of a tier carries (`lot = A`, `lot = B`) taken off, when ALL of the tier's texts start with
 *  the same one: the axis title names the columns, so a bracket and a tick label keep only the level. A tier whose texts do not share
 *  such a prefix is returned as it was. */
export function stripTierPrefix(texts: readonly string[]): string[] {
  const sep = " = ";
  const at = texts[0]?.indexOf(sep) ?? -1;
  if (at <= 0) return [...texts];
  const prefix = texts[0].slice(0, at + sep.length);
  if (!texts.every((t) => t.startsWith(prefix) && t.length > prefix.length)) return [...texts];
  return texts.map((t) => t.slice(prefix.length));
}

/** A nested axis's [outer, inner] pairs with both tiers' repeated "column = " taken off (`stripTierPrefix`), as drawn under brackets. */
export function bracketPairs(pairs: readonly [string, string][]): [string, string][] {
  const outer = stripTierPrefix(pairs.map((p) => p[0]));
  const inner = stripTierPrefix(pairs.map((p) => p[1]));
  return pairs.map((_, i): [string, string] => [outer[i], inner[i]]);
}

/** A facet panel's own [outer, inner] pairs as the export carries them: the plain pairs, or (with brackets) without the repeated "column = ". */
export const facetTiers = (pairs: readonly [string, string][] | undefined, brackets: boolean): [string, string][] | null =>
  pairs ? (brackets ? bracketPairs(pairs) : [...pairs]) : null;
