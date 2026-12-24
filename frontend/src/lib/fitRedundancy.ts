// The warning of a fit that converged with parameters the data cannot separate
// (calc/fit_degeneracy.redundancy_warning): not a failure, but it must be seen.

const REDUNDANT = /cannot be determined/;

/** The redundancy warnings of `results`, once each. */
export function redundancyTexts(...results: (object | null | undefined)[]): string[] {
  const all = results.flatMap((r) => {
    const w = (r as { warnings?: unknown } | null | undefined)?.warnings;
    return Array.isArray(w) ? w.filter((t): t is string => typeof t === "string" && REDUNDANT.test(t)) : [];
  });
  return [...new Set(all)];
}
