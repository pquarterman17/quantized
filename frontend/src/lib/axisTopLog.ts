// A LOG top X axis (item 54): its ticks are decades (1 x 10^k), then 2 and 5, then the other digits, instead of the evenly spaced nice numbers of a
// linear one. Only the choice of tick VALUES changes: where a value sits is still the inverse of the top axis' own map, so the labels stay the
// true values of the formula. The export's twin is `calc/axis_top_log.py`; both read tests/fixtures/wire/axis_top_own.json.

/** The digits tried after a decade, nicest first: `LOG_DIGITS[r]` is the set of rank `r` (rank 0 is the decade itself). */
export const LOG_DIGITS: readonly (readonly number[])[] = [[1], [2, 5], [3, 4, 6, 7, 8, 9]];

/** Every `d x 10^k` inside [lo, hi] (lo > 0) for a digit of the first `ranks` sets, with its rank. */
export function logRanked(lo: number, hi: number, ranks: number): Map<number, number> {
  const out = new Map<number, number>();
  if (!(lo > 0 && hi > lo && Number.isFinite(hi))) return out;
  for (let k = Math.floor(Math.log10(lo)) - 1; k <= Math.ceil(Math.log10(hi)); k++) {
    for (let r = 0; r < Math.min(ranks, LOG_DIGITS.length); r++) {
      for (const d of LOG_DIGITS[r]) {
        const v = Number((d * 10 ** k).toPrecision(12));
        if (v >= lo * (1 - 1e-9) && v <= hi * (1 + 1e-9)) out.set(v, r);
      }
    }
  }
  return out;
}

/** The label of a log tick: plain up to 100000 and down to 0.0001, else `m e k` (1e6, 2.5e-6). Twin: `log_label` in Python. */
export function logLabel(v: number): string {
  const e = Math.floor(Math.log10(Math.abs(v)) + 1e-9);
  if (e >= 6 || e <= -5) return `${Number((v / 10 ** e).toPrecision(3))}e${e}`;
  return String(Number(v.toPrecision(6)));
}
