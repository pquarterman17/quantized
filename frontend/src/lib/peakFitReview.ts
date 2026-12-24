// Fit-quality review for the Peaks workshop: where each peak's fit may look
// (its window), and which fitted rows no longer look like the peak that was
// detected. Pure lib - no store, no React; the Peaks panel and usePeaks use it.
//
// WHY. "Fit each" used to fit every peak in an independent +-3 FWHM window that
// overlaps its neighbours, with an unbounded simplex. On a real XRD scan
// (La2NiO4, 23 detected peaks) a peak at 58.09 deg walked onto its neighbour at
// 57.68, a 68.35/68.82 pair merged into one 0.87-wide peak, and a fit that
// left its window was dropped without a word (23 became 22). Nothing told the
// user. The windows below keep a fit attributable to its own peak, and the
// flags say plainly when a result still deserves a second look.

import type { FittedPeak, Peak } from "./types";
import type { KaLines } from "./xrdWavelength";

/** A fit window is +- this many detected FWHM around the detected centre. */
export const WINDOW_HALF_FWHM = 3;
/** A centre that moved more than this many detected FWHM left its own peak: a
 *  real refinement shifts by a small fraction of a width. */
export const MOVED_FWHM_FRAC = 0.5;
/** A fitted width outside [1/MAX, MAX] x the detected width is not the peak
 *  that was found (a wide one has absorbed a neighbour or the background). */
export const WIDTH_RATIO_MAX = 2;
/** Two fitted centres closer than this many FWHM (the narrower one's) are one
 *  peak counted twice: two Lorentzians that close are not resolvable. */
export const MERGE_FWHM_FRAC = 0.5;
/** Detected neighbours closer than this many FWHM (the wider one's) have
 *  overlapping tails, so an independent fit of either is contaminated by the
 *  other: the joint fit is the right tool. */
export const OVERLAP_FWHM = 2;

/** How far (deg 2θ) the Kα2 copy of a Kα1 reflection at `center` sits above it (Bragg's law), 0 if undefined. */
export function ka2Shift(center: number, ka: KaLines): number {
  const s = Math.sin((center * Math.PI) / 360) * (ka.ka2_a / ka.ka1_a);
  return s > 0 && s < 1 ? (360 / Math.PI) * Math.asin(s) - center : 0;
}

export type PeakFlagKind = "moved" | "width" | "merged" | "bound" | "unconverged" | "overlap" | "area";

/** Said wherever an `areaWindowed` area is shown. */
export const WINDOW_AREA_NOTE = "Area covers the fit window only: the fitted tails are too heavy to integrate.";

export interface PeakFlag {
  kind: PeakFlagKind;
  text: string;
}

/** The seed a fitted row came from (its detected peak). */
export interface PeakSeed {
  center: number;
  fwhm: number;
}

/** A detected peak whose fit was rejected. It is kept, with the reason. */
export interface SkippedPeak {
  index: number; // 0-based position among the detected peaks
  center: number;
  reason: string;
}

/** Per-fit facts the backend reports beyond the numbers. */
export interface FitMeta {
  atBound?: boolean;
  converged?: boolean;
  areaWindowed?: boolean;
}

export interface PeakReview {
  /** `fitFingerprint` of the rows this review describes. The shown rows are
   *  re-derived from the saved table after every fit (a new object each
   *  time), so identity cannot pair them; their VALUES can, and a hand edit
   *  or a removal changes them, which retires the review rather than leaving
   *  it stale. */
  fingerprint: string;
  /** One entry per fitted row, in row order. */
  rows: PeakFlag[][];
  skipped: SkippedPeak[];
  /** Fitted rows with at least one flag, plus every skipped peak. */
  needReview: number;
}

/** Below this fraction of the tallest peak a height is rounding, not a peak: far under any measured range (a thin film
 *  beside its substrate is about 1e-7). A joint fit that finds no peak at a seed leaves such a height behind. */
const VANISHED_FRAC = 1e-9;

/** The peaks that still have a height: what "Label all" labels. */
export function withHeight<T extends { height: number }>(peaks: readonly T[]): T[] {
  const top = peaks.reduce((m, p) => (Number.isFinite(p.height) ? Math.max(m, Math.abs(p.height)) : m), 0);
  return peaks.filter((p) => !(Math.abs(p.height) <= VANISHED_FRAC * top));
}

/** Why a single-peak fit was rejected, in words. */
export function skipReason(code: string): string {
  switch (code) {
    case "center-drift": return "the fit left its window";
    case "fwhm-too-wide": return "the fitted width was implausibly wide";
    case "no-peak": return "the fit found no peak in its window";
    case "window-too-narrow": return "too few points in the window";
    case "too-few-points": return "too few data points";
    case "fminsearch-error": return "the fit did not run";
    default: return code ? `fit rejected (${code})` : "fit rejected";
  }
}

const finitePos = (v: number): boolean => Number.isFinite(v) && v > 0;

/** [lo, hi] per peak (input order): +-WINDOW_HALF_FWHM FWHM, cut at the midpoint
 *  to the nearest neighbouring centre on each side, so no two windows overlap
 *  and a fit cannot walk onto the next peak. */
export function fitWindows(peaks: readonly Pick<Peak, "center" | "fwhm">[]): [number, number][] {
  const order = peaks.map((_, i) => i).sort((a, b) => peaks[a].center - peaks[b].center);
  const out: [number, number][] = peaks.map((p) => {
    const half = (finitePos(p.fwhm) ? p.fwhm : 1) * WINDOW_HALF_FWHM;
    return [p.center - half, p.center + half];
  });
  for (let k = 0; k < order.length; k++) {
    const i = order[k];
    if (k > 0) out[i][0] = Math.max(out[i][0], (peaks[order[k - 1]].center + peaks[i].center) / 2);
    if (k < order.length - 1) out[i][1] = Math.min(out[i][1], (peaks[i].center + peaks[order[k + 1]].center) / 2);
  }
  return out;
}

/** The numbers a review depends on, as one comparable string. */
export function fitFingerprint(fitted: readonly FittedPeak[] | undefined): string {
  return JSON.stringify((fitted ?? []).map((f) => [f.center, f.fwhm, f.height, f.area]));
}

/** Flags for fitted rows. `seeds[i]` is row i's detected peak (null when unknown). */
export function reviewFit(
  seeds: readonly (PeakSeed | null)[],
  fitted: readonly FittedPeak[],
  opts: {
    meta?: readonly FitMeta[]; skipped?: readonly SkippedPeak[]; allConverged?: boolean | null;
    /** The fits were tied Kα1 + Kα2 doublets: a detected width includes the unresolved Kα2. */
    ka?: KaLines | null;
  } = {},
): Omit<PeakReview, "fingerprint"> {
  const rows: PeakFlag[][] = fitted.map((f, i) => {
    const flags: PeakFlag[] = [];
    const seed = seeds[i];
    if (seed && finitePos(seed.fwhm)) {
      const shift = Math.abs(f.center - seed.center);
      if (shift > MOVED_FWHM_FRAC * seed.fwhm) {
        flags.push({ kind: "moved", text: `centre moved ${shift.toPrecision(2)} from the detected ${seed.center.toPrecision(5)}` });
      }
      // A detected width includes the Kα2 copy the doublet fit models separately: it can exceed the
      // single-line width by up to the doublet's separation, so the fitted width may fall that far short.
      const merged = opts.ka ? Math.min(ka2Shift(seed.center, opts.ka), seed.fwhm) : 0;
      const ratio = f.fwhm / seed.fwhm;
      if (!(ratio >= (1 - merged / seed.fwhm) / WIDTH_RATIO_MAX && ratio <= WIDTH_RATIO_MAX)) {
        flags.push({ kind: "width", text: `width is ${ratio.toPrecision(2)}x the detected width` });
      }
    }
    const m = opts.meta?.[i];
    if (m?.areaWindowed) flags.push({ kind: "area", text: WINDOW_AREA_NOTE });
    if (m?.atBound) flags.push({ kind: "bound", text: "centre sits on its window edge" });
    if (m?.converged === false || opts.allConverged === false) flags.push({ kind: "unconverged", text: "the fit did not converge" });
    return flags;
  });
  for (let i = 0; i < fitted.length; i++) {
    for (let j = i + 1; j < fitted.length; j++) {
      const narrow = Math.min(fitted[i].fwhm, fitted[j].fwhm);
      if (Math.abs(fitted[i].center - fitted[j].center) < MERGE_FWHM_FRAC * narrow) {
        const text = `merged: peaks ${i + 1} and ${j + 1} fitted onto the same position`;
        rows[i].push({ kind: "merged", text });
        rows[j].push({ kind: "merged", text });
      }
    }
  }
  seeds.forEach((s, i) => {
    if (!s || !rows[i]) return;
    const near = seeds.some((o, j) => j !== i && o != null &&
      Math.abs(o.center - s.center) < OVERLAP_FWHM * Math.max(o.fwhm, s.fwhm));
    if (near) rows[i].push({ kind: "overlap", text: "overlaps a neighbouring peak: try Fit all together" });
  });
  const skipped = [...(opts.skipped ?? [])];
  return { rows, skipped, needReview: rows.filter((r) => r.length > 0).length + skipped.length };
}
