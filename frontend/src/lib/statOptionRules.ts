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

/** A marginal strip's bin width: a positive finite number (`bin_spec`). */
export const binWidthRefusal = (w: number): string | null => (finite(w) && w > 0 ? null : "the bin width must be greater than 0");

/** A marginal strip's first bin edge: any finite number. */
export const binStartRefusal = (s: number): string | null => (finite(s) ? null : "the bin start must be a number");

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
