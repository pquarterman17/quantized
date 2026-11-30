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
