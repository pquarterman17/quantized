// Small-angle scattering window: what the resolution column says (pure).

import type { SansData } from "./useSans";

/** dQ/Q (lowest, highest) over the points a fit used, or null without a resolution column. */
export function dqRange(data: SansData, used: readonly number[]): [number, number] | null {
  if (!data.dq || data.slit !== null) return null;
  let lo = Infinity;
  let hi = 0;
  for (const k of used) {
    const r = data.dq[k]! / data.q[k]!;
    if (Number.isFinite(r) && r > 0) {
      lo = Math.min(lo, r);
      hi = Math.max(hi, r);
    }
  }
  return hi > 0 ? [lo, hi] : null;
}

/** A Gaussian resolution of more than 30 % of Q is a poor description of the instrument: say so. */
export function resolutionWarnings(data: SansData, used: readonly number[]): string[] {
  const r = dqRange(data, used);
  if (!r || r[1] <= 0.3) return [];
  return [`The resolution dQ is ${Math.round(100 * r[1])} % of Q at its widest. A Gaussian is a crude description of the instrument there; start the Q range higher if it matters.`];
}
