// Reflectometry workspace: the words the header adds to the status chip. The chip says WHAT the fit is (good, poor, not
// converged); this says how far it is, in the number a scientist reads: the reduced chi-squared of the fit on show, or of the
// starting model while nothing is fitted. Pure.

import type { ReflFitResult } from "../../../lib/api/reflectivity";
import { formatNum, objectiveSummary } from "../reflectivity/reflFitModel";

export interface ChiInput {
  running: boolean;
  /** The fit on show (live), or null. */
  result: Pick<ReflFitResult, "weighting" | "reduced_chi2" | "reduced_sum_sq_log"> | null;
  /** The fit's model, settings or data changed since it ran. */
  stale: boolean;
  /** The starting model's reduced chi-squared (1/dR weighting only), or null. */
  startingChi2: number | null;
}

export interface ChiText {
  kind: "fitted" | "starting";
  /** "reduced χ² 1.23" */
  text: string;
  /** One sentence for the tooltip. */
  title: string;
}

/** The number beside the chip, or null when there is none to show (running, out of date, nothing to compare). */
export function chiText(i: ChiInput): ChiText | null {
  if (i.running) return null;
  if (i.result) {
    if (i.stale) return null;
    const o = objectiveSummary(i.result);
    if (o.value === null || !Number.isFinite(o.value)) return null;
    return { kind: "fitted", text: `${o.label} ${formatNum(o.value)}`, title: "How well the fitted values describe the data: 1 is a fit within the uncertainties." };
  }
  if (i.startingChi2 !== null && Number.isFinite(i.startingChi2)) {
    return { kind: "starting", text: `start reduced χ² ${formatNum(i.startingChi2)}`, title: "The model as it stands against the data. Not a fit result." };
  }
  return null;
}

/** "2 min 10 s", "45 s", "under 1 s": a time estimate in words. */
export function durationText(seconds: number): string {
  if (!Number.isFinite(seconds) || seconds < 1) return "under 1 s";
  const s = Math.round(seconds);
  if (s < 60) return `${s} s`;
  const m = Math.floor(s / 60);
  const rest = s % 60;
  return rest === 0 ? `${m} min` : `${m} min ${rest} s`;
}
