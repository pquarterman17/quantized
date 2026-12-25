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

export type Smear = "pinhole" | "slit" | "none";

/** The result-conditions chip for how a fit or plot was smeared (null: smearing does not apply to it). */
export function smearChip(how: Smear | null | undefined): { label: string; title: string } | null {
  if (how === "pinhole") return { label: "Smeared: dQ", title: "The model is averaged over the Gaussian resolution of each point." };
  if (how === "slit") return { label: "Smeared: dQl", title: "The model, or the graph, is the slit-smeared curve, not a desmeared one." };
  if (how === "none") return { label: "Not smeared", title: "No resolution column was picked." };
  return null;
}

/** The one-sentence warning that a fit was compared with the data as if the instrument were perfect. */
export const notSmeared = (how: Smear | null | undefined): string[] =>
  how === "none" ? ["Not smeared: no resolution column (dQ or dQl) was picked."] : [];
