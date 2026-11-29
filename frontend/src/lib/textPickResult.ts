// A saved Fit Y by X / Variability result names its columns by channel index. A pick of a CSV text
// column (lib/groupableColumns appends those after the sheet's real channels) is such an index too, so it
// is only as stable as the sheet's text columns. The result also records each picked column's LABEL
// (`selection.channels`), and a text-column pick is honoured only while that label is still the one at the
// index: a renamed or missing text column makes the result decline to reopen, never regroup by
// another column. A release that predates text-column picks bounds the recipe by the real channel count
// and declines the same way (`fitYByXRecipe` / `variabilityRecipe` return null).
//
// A text column that only MOVED (another text column added before it) is found again by its recorded name:
// exact first, else a unique case-insensitive match, else the result declines (`resolveTextPicks`).

import type { AnalysisResult } from "./analysisResult";
import { withTextGroupChannels } from "./groupableColumns";
import type { Dataset } from "./types";

/** The live text-channel index of the column a result recorded as `label`: an exact name first, else a UNIQUE
 *  case / whitespace-insensitive match; null when there is none or it is ambiguous (never a guess). Only text columns
 *  (past the sheet's `width` real channels) are searched. */
export function textChannelByName(labels: readonly string[], width: number, label: string): number | null {
  const fold = (t: string): string => t.trim().toLowerCase();
  for (const same of [(n: string) => n === label, (n: string) => fold(n) === fold(label)]) {
    const hits = labels.flatMap((n, i) => (i >= width && same(n) ? [i] : []));
    if (hits.length > 0) return hits.length === 1 ? hits[0] : null;
  }
  return null;
}

/** `picks` with every text-column pick that MOVED re-pointed at the column of its recorded name (null stays null).
 *  null when one cannot be: the real channels are held by position (a recorded text pick is one past them, so a
 *  moved real channel never resolves into a text column), and a text pick with no unique column of that name declines. */
export function resolveTextPicks(result: AnalysisResult, source: Dataset, picks: readonly (number | null)[]): (number | null)[] | null {
  const width = source.data.labels.length;
  const labels = withTextGroupChannels(source).data.labels;
  const recorded = result.selection?.channels ?? [];
  const out: (number | null)[] = [];
  for (const pick of picks) {
    if (pick === null || pick < width) { out.push(pick); continue; }
    const entry = recorded.find((channel) => channel.index === pick);
    if (!entry) return null;
    const now = entry.label === labels[pick] ? pick : textChannelByName(labels, width, entry.label);
    if (now === null) return null;
    out.push(now);
  }
  const used = out.filter((v) => v !== null);
  return new Set(used).size === used.length ? out : null;
}

/** `recipe` with the columns named by `keys` resolved through `resolveTextPicks` (null when any declines). Without a
 *  source there is nothing to check against: the recipe as it is. */
export function resolvedRecipe<T extends object>(result: AnalysisResult, source: Dataset | undefined, recipe: T | null, keys: readonly (keyof T)[]): T | null {
  if (!recipe || !source) return recipe;
  const picks = resolveTextPicks(result, source, keys.map((k) => recipe[k] as number | null));
  if (!picks) return null;
  const channels = withTextGroupChannels(source).data.labels.length;
  if (picks.some((v) => v !== null && v >= channels)) return null;
  return { ...recipe, ...Object.fromEntries(keys.map((k, i) => [k, picks[i]])) };
}

/** True when every pick that names a text column can be resolved (it is still there under its label, or found by name). */
export function textPicksHold(result: AnalysisResult, source: Dataset, picks: readonly (number | null)[]): boolean {
  return resolveTextPicks(result, source, picks) !== null;
}
