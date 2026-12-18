// The simultaneous peak fit split into its parts: each fitted peak's own profile and the polynomial
// baseline, from the same `profile` / `polyAt` as the composite (lib/peakComposite.ts), so
// sum(peaks) + baseline = compositeCurve to rounding. Pure lib.

import type { FitPart } from "./fitPartsOverlay";
import { polyAt, profile, type CompositePeak } from "./peakComposite";

export interface PeakComponents {
  /** Each peak's profile alone (zero baseline), per `xs` entry. */
  peaks: (number | null)[][];
  baseline: (number | null)[];
}

/** Null where `x` is not finite or outside `range` (as compositeCurve), or where the value is not finite. */
export function peakComponents(
  model: string,
  peaks: readonly CompositePeak[],
  bgCoeffs: readonly number[],
  xs: readonly number[],
  range?: { lo: number; hi: number },
): PeakComponents {
  const ok = (x: number) => Number.isFinite(x) && !(range && (x < range.lo || x > range.hi));
  const fin = (v: number): number | null => (Number.isFinite(v) ? v : null);
  return {
    peaks: peaks.map((p) => xs.map((x) => (ok(x) ? fin(profile(model, p, x)) : null))),
    baseline: xs.map((x) => (ok(x) ? fin(polyAt(bgCoeffs, x)) : null)),
  };
}

/** The overlay's parts: one per peak, drawn on the baseline, then the baseline. `keep` marks rows to blank (dropped rows). */
export function peakParts(c: PeakComponents, keep: (row: number) => boolean): FitPart[] {
  const mask = (y: (number | null)[]) => y.map((v, i) => (keep(i) ? v : null));
  const onBase = (y: (number | null)[]) => y.map((v, i) => (v === null || c.baseline[i] == null ? null : v + c.baseline[i]!));
  return [
    ...c.peaks.map((y, k): FitPart => ({ label: `peak ${k + 1}`, y: mask(onBase(y)), legend: k === 0 ? "peak components" : "" })),
    { label: "fit baseline", y: mask(c.baseline), legend: "fit baseline", base: true },
  ];
}
