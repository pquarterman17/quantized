// Counting-statistics weights for the joint peak fit: is the Y of this scan COUNTS, and how many counts is
// one unit of it? Intensity in cps is not counts: a point that read 10 cps over 24 s carries 240 counts and
// a far smaller relative noise than one over 1 s. So the scale is taken from what the file says, never
// guessed: raw counts (a counts unit and whole numbers) -> 1; a rate (cps, counts/s) with a counting time
// per point in the metadata -> that time; anything else is UNKNOWN, and the fit then weights by 1/sqrt(y)
// RELATIVELY (the backend says so in its result) - correct in shape, not in absolute chi-squared. Pure.

import { countScale } from "../../../lib/countScale";

export { countScale };
export type { CountScale } from "../../../lib/countScale";

/** The /fit-multi fields for the weighting choice: nothing when off. */
export function weightingFields(on: boolean, unit: string | undefined, y: readonly number[], metadata: Record<string, unknown> | undefined):
  { weighting?: "counts"; count_scale?: number } {
  if (!on) return {};
  const { scale } = countScale(unit, y, metadata);
  return { weighting: "counts", ...(scale !== null ? { count_scale: scale } : {}) };
}
