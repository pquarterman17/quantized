// Counting-statistics weights for the joint peak fit: is the Y of this scan COUNTS, and how many counts is
// one unit of it? Intensity in cps is not counts: a point that read 10 cps over 24 s carries 240 counts and
// a far smaller relative noise than one over 1 s. So the scale is taken from what the file says, never
// guessed: raw counts (a counts unit and whole numbers) -> 1; a rate (cps, counts/s) with a counting time
// per point in the metadata -> that time; anything else is UNKNOWN, and the fit then weights by 1/sqrt(y)
// RELATIVELY (the backend says so in its result) - correct in shape, not in absolute chi-squared. Pure.

/** Metadata keys that hold the counting time of ONE point (s): XRDML `counting_time`, Bruker `time_per_step`. */
const TIME_KEYS = ["counting_time", "time_per_step", "step_time", "count_time", "dwell_time"] as const;
const COUNTS_UNIT = /^(counts?|cts?|events?)$/i;
const RATE_UNIT = /^(cps|c\/s|cts?\/s|counts?\/s|counts?\s*per\s*second|1\/s|s\^?-1|hz)$/i;

export interface CountScale {
  /** Counts per unit of Y, or null when the file does not say. */
  scale: number | null;
  /** One sentence for the UI: what the weights are based on. */
  note: string;
}

export function countScale(unit: string | undefined, y: readonly number[], metadata: Record<string, unknown> | undefined): CountScale {
  const u = (unit ?? "").trim();
  if (COUNTS_UNIT.test(u)) {
    const whole = y.every((v) => !Number.isFinite(v) || Math.abs(v - Math.round(v)) < 1e-9);
    if (whole) return { scale: 1, note: "Y is raw counts: weights are 1/√counts." };
    return { scale: null, note: "Y is labelled counts but is not whole numbers (scaled), so the counts are unknown: relative 1/√Y weights." };
  }
  if (RATE_UNIT.test(u)) {
    for (const k of TIME_KEYS) {
      const t = metadata?.[k];
      if (typeof t === "number" && Number.isFinite(t) && t > 0) {
        return { scale: t, note: `Y is a rate and each point counted ${t} s: weights are 1/√counts.` };
      }
    }
    return { scale: null, note: "Y is a rate and the file has no counting time per point, so the counts are unknown: relative 1/√Y weights." };
  }
  return { scale: null, note: "The Y unit is not counts or a rate, so the counts are unknown: relative 1/√Y weights." };
}

/** The 1-sigma counting error of one value `y` whose counts-per-unit is `scale`: sqrt(max(|y| t, 1)) / t.
 *  `scale` null (unknown) keeps the relative sqrt(max(|y|, 1)). A zero-count point gets one count, never zero. */
export function countSigma(y: number, scale: number | null): number {
  const t = scale ?? 1;
  return Math.sqrt(Math.max(Math.abs(y) * t, 1)) / t;
}
