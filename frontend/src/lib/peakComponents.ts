// The simultaneous peak fit split into its parts: each fitted peak's own profile and the polynomial
// baseline, from the same `profile` / `polyAt` as the composite (lib/peakComposite.ts), so
// sum(peaks) + baseline = compositeCurve to rounding.
//
// DRAWING (`FitOverlay.band` entries with `part`, lib/fitBandOverlay.ts; one rule for the canvas, the legend and
// the vector export): a peak is a thin SOLID line in its composite's colour (the composite itself is dashed), the
// baseline dotted grey. The legend stays short: ONE row "peak components" (on the first peak, the rest carry ""
// = no row) and one "fit baseline" (not "peaks" / "baseline": the peak markers and a baseline preview own
// those names), however many peaks were fit. A peak is drawn ON the baseline (profile + baseline), so it sits on
// the data it describes instead of at the foot of the plot. Pure lib.

import type { FitBandEdges } from "./fitBandOverlay";
import { peakAt, polyAt, type CompositePeak, type Ka2 } from "./peakComposite";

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
  ka?: Ka2 | null,
): PeakComponents {
  const ok = (x: number) => Number.isFinite(x) && !(range && (x < range.lo || x > range.hi));
  const fin = (v: number): number | null => (Number.isFinite(v) ? v : null);
  return {
    peaks: peaks.map((p) => xs.map((x) => (ok(x) ? fin(peakAt(model, p, x, ka)) : null))),
    baseline: xs.map((x) => (ok(x) ? fin(polyAt(bgCoeffs, x)) : null)),
  };
}

/** The overlay's parts: one per peak, drawn on the baseline, then the baseline. `keep` marks rows to blank (dropped rows). */
export function peakParts(c: PeakComponents, keep: (row: number) => boolean): FitBandEdges {
  const mask = (y: (number | null)[]) => y.map((v, i) => (keep(i) ? v : null));
  const onBase = (y: (number | null)[]) => y.map((v, i) => (v === null || c.baseline[i] == null ? null : v + c.baseline[i]!));
  return [
    ...c.peaks.map((y, k) => ({ label: `peak ${k + 1}`, y: mask(onBase(y)), legend: k === 0 ? "peak components" : "", part: "peak" as const })),
    { label: "fit baseline", y: mask(c.baseline), legend: "fit baseline", part: "base" as const },
  ];
}
