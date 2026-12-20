// Moved verbatim from lib/facet.ts (bundle diet slice 42): only an on-demand store action calls it.

/** Suggest manual axis breaks by gap detection over a (usually sorted) x
 *  column: any adjacent-point gap at least `gapFactor`× the MEDIAN adjacent
 *  gap is a candidate break — the elided `[loBeforeGap, hiAfterGap]` x-range.
 *  Pure detection only (no decision on how many breaks to keep — a caller
 *  can sort the result by gap width and take the top N). Matches the export
 *  contract `calc.figure._validate_overrides`'s `x_breaks` expects: sorted,
 *  non-overlapping `[lo, hi]` pairs with `lo < hi`, `lo`/`hi` both inside the
 *  data range. Needs >=3 finite points to have a meaningful "typical" gap;
 *  returns `[]` otherwise. */
export function suggestBreaks(xs: readonly number[], gapFactor = 4): [number, number][] {
  const finite = xs.filter((v) => Number.isFinite(v)).sort((a, b) => a - b);
  if (finite.length < 3) return [];
  const gaps: number[] = [];
  for (let i = 1; i < finite.length; i++) gaps.push(finite[i] - finite[i - 1]);
  const sortedGaps = [...gaps].sort((a, b) => a - b);
  const median = sortedGaps[Math.floor(sortedGaps.length / 2)];
  if (!(median > 0)) return [];
  const breaks: [number, number][] = [];
  for (let i = 0; i < gaps.length; i++) {
    if (gaps[i] >= median * gapFactor) breaks.push([finite[i], finite[i + 1]]);
  }
  return breaks;
}
