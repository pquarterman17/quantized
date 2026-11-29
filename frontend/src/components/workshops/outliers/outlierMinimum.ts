// How many finite values each outlier test needs, said in the panel's own words BEFORE a request is sent. The backend
// refuses a smaller sample with a raw message ("grubbs_test needs at least 3 finite observations") and a 422, which the
// panel used to show as typed; the limits are `calc/stats_outliers.py`'s (grubbs 3, Rosner k + 2, Dixon Q 3 to 30, MAD 2).
// One predicate, so what the panel refuses is exactly what the route would.

export type OutlierMethodName = "grubbs" | "rosner" | "dixon-q" | "mad";

interface Limit { name: string; min: number; max?: number }

const limit = (method: OutlierMethodName, k: number): Limit => {
  switch (method) {
    case "grubbs": return { name: "Grubbs' test", min: 3 };
    case "rosner": return { name: `Rosner's generalized ESD test for k = ${k}`, min: k + 2 };
    case "dixon-q": return { name: "Dixon's Q test", min: 3, max: 30 };
    default: return { name: "The MAD screen", min: 2 };
  }
};

/** The fewest finite values `method` reads: what a subset range must leave (lib/analysisSubset). */
export const outlierMinimum = (method: OutlierMethodName, k: number): number => limit(method, k).min;

/** Why `finite` values cannot be screened by `method` (`k` is Rosner's), or null when there are enough. */
export function outlierMinimumRefusal(method: OutlierMethodName, finite: number, k: number): string | null {
  const { name, min, max } = limit(method, k);
  if (finite < min) return `${name} needs at least ${min} values; this selection has ${finite}`;
  if (max !== undefined && finite > max) return `${name} needs ${min} to ${max} values; this selection has ${finite}`;
  return null;
}
