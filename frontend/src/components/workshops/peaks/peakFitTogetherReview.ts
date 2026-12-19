// Quality review of a "Fit all together" result against the detected peaks.

import { fitFingerprint, reviewFit, type PeakReview } from "../../../lib/peakFitReview";
import type { PeakSeed } from "../../../lib/api/peaks";
import type { MultiFitResult, Peak } from "../../../lib/types";
import type { KaLines } from "../../../lib/xrdWavelength";

export function seedsFrom(peaks: Peak[]): PeakSeed[] {
  return peaks.map((p) => ({ center: p.center, fwhm: p.fwhm, height: p.height }));
}

/** Row i of a joint fit is detected peak i (same order, same count); a result
 *  with a different count cannot be paired, so it gets no seed comparison. */
export function togetherReview(res: MultiFitResult, peaks: readonly Peak[], ka?: KaLines | null): PeakReview {
  const paired = res.peaks.length === peaks.length;
  const seeds = res.peaks.map((_, i) => (paired ? { center: peaks[i].center, fwhm: peaks[i].fwhm } : null));
  return { fingerprint: fitFingerprint(res.peaks), ...reviewFit(seeds, res.peaks, { allConverged: res.converged ?? null, ka }) };
}
