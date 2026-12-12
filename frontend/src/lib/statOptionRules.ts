// The numeric Stat option fields' bounds, in ONE place. Each `*Refusal` returns the reason a value is
// refused, or null when it is accepted; the toolbar field (`Stage/StatOptionField`), the saved-value
// cleaners (`statQQOpts`, `statDist2Extra`) and the backend's own checks (`check_qq_options`,
// `ParetoOptions.cutoff`, `calc/statplots_binwidth.bin_spec`) all state the same intervals, so a field
// never shows a value the figure ignores and a saved file never holds one the route would refuse.

const finite = (n: number) => Number.isFinite(n);

/** The Q-Q band level as a FRACTION: strictly between 0 and 1 (the route's `0 < level < 1`). */
export const qqLevelRefusal = (level: number): string | null =>
  finite(level) && level > 0 && level < 1 ? null : "the level must be strictly between 0 and 100 %";

/** The Pareto reference percent: strictly between 0 and 100 (`ParetoOptions.cutoff`). */
export const paretoCutoffRefusal = (p: number): string | null =>
  finite(p) && p > 0 && p < 100 ? null : "the reference must be strictly between 0 and 100 %";

/** The top of the Pareto's right axis: 100 to 1000 (`ParetoOptions.right_max`); the line runs to 100, so a lower top would cut it. */
export const paretoRightMaxRefusal = (p: number): string | null =>
  finite(p) && p >= 100 && p <= 1000 ? null : "the right axis top must be between 100 and 1000 %";

/** A marginal strip's bin width: a positive finite number (`bin_spec`). */
export const binWidthRefusal = (w: number): string | null => (finite(w) && w > 0 ? null : "the bin width must be greater than 0");

/** A marginal strip's first bin edge: any finite number. */
export const binStartRefusal = (s: number): string | null => (finite(s) ? null : "the bin start must be a number");

/** A ridgeline value-axis limit: any finite number (one end may be blank). */
export const axisLimitRefusal = (v: number): string | null => (finite(v) ? null : "the limit must be a number");

/** The most bandwidths a ridgeline density may extend past its data (`RIDGE_CUT_MAX`). */
export const RIDGE_CUT_MAX = 10;

/** A ridgeline density's extension past its data, in bandwidths: 0 to `RIDGE_CUT_MAX` (the route's `0 <= cut <= 10`). */
export const ridgeCutRefusal = (c: number): string | null =>
  finite(c) && c >= 0 && c <= RIDGE_CUT_MAX ? null : `the extension must be within 0 to ${RIDGE_CUT_MAX} bandwidths`;

/** A ridge's fill opacity: above 0, at most 1 (the route's `0 < alpha <= 1`). */
export const ridgeAlphaRefusal = (a: number): string | null => (finite(a) && a > 0 && a <= 1 ? null : "the opacity must be above 0 and at most 1");

/** The most bins a Stat histogram's fixed width or count may make (`calc/statplots_hist_opts.MAX_BINS`). */
export const MAX_HIST_BINS = 2000;

/** The refusal of a bin width: above 0, and not more than `MAX_HIST_BINS` bins over begin..end (the draw's own range when blank). */
export function widthRefusal(w: number, begin: number | undefined, end: number | undefined): string | null {
  if (!(w > 0)) return "the bin width must be greater than 0";
  if (begin === undefined || end === undefined || end <= begin) return null;
  const n = Math.ceil(Math.round(((end - begin) / w) * 1e9) / 1e9);
  return n > MAX_HIST_BINS ? `a width of ${w} makes ${n} bins; at most ${MAX_HIST_BINS}` : null;
}
export const countRefusal = (n: number): string | null =>
  Number.isInteger(n) && n >= 1 && n <= MAX_HIST_BINS ? null : `the number of bins must be a whole number from 1 to ${MAX_HIST_BINS}`;
/** An end must be above the begin; a begin below the end (each given the other, or undefined). */
export const endRefusal = (end: number, begin: number | undefined): string | null =>
  begin !== undefined && end <= begin ? "the end must be above the begin" : null;
export const beginRefusal = (begin: number, end: number | undefined): string | null =>
  end !== undefined && end <= begin ? "the begin must be below the end" : null;

const PLAIN_NUMBER = /^[+-]?(?:\d+\.?\d*|\.\d+)(?:e[+-]?\d+)?$/i;

/** The number a field's text spells, or NaN: plain decimal or scientific notation only. `Number()` also reads "0x10",
 *  "0b11", "Infinity" and "1_0"; no numeric option means those. */
export const plainNumber = (text: string): number => {
  const t = text.trim();
  return PLAIN_NUMBER.test(t) ? Number(t) : Number.NaN;
};

/** The percent a Q-Q level FRACTION is shown as: the shortest number that, divided by 100, gives the level back to
 *  within a few ULPs (`level * 100` itself carries float noise, "99.99999000000001"), so a valid 0.9999999 shows
 *  99.99999 (never "100") and 1e-7 shows 0.00001 (never "0"), and retyping what the field shows is accepted. */
export const levelPercent = (level: number): number => {
  const exact = level * 100;
  for (let digits = 1; digits <= 17; digits += 1) {
    const p = Number(exact.toPrecision(digits));
    if (Math.abs(p / 100 - level) <= level * 4 * Number.EPSILON) return p;
  }
  return exact;
};

/** The Q-Q level FRACTION a typed percent means: `99.99 / 100` is 0.9998999999999999, so the quotient is rounded to
 *  15 significant digits, which keeps a decimal the user typed (0.9999) the closest double to what they meant. */
export const levelFraction = (percent: number): number => Number((percent / 100).toPrecision(15));
