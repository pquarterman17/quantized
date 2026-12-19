// The "Fit all together" request body, and the quality review of its result against the detected peaks.

import { fitFingerprint, reviewFit, type PeakFlag, type PeakReview } from "../../../lib/peakFitReview";
import type { PeakSeed } from "../../../lib/api/peaks";
import type { MultiFitResult, Peak } from "../../../lib/types";
import type { KaLines } from "../../../lib/xrdWavelength";
import type { PeakFitOptions } from "./peakTypes";
import { weightingFields } from "./peakWeighting";

export function seedsFrom(peaks: Peak[]): PeakSeed[] {
  return peaks.map((p) => ({ center: p.center, fwhm: p.fwhm, height: p.height }));
}

/** The /api/peaks/fit-multi body: the seeds, the fit options, the source's Kα lines and, when the user
 *  chose it, counting-statistics weights (the Y unit and counting time decide what a count is). */
export function multiFitBody(
  x: number[], y: number[], peaks: Peak[], opts: PeakFitOptions, ka: KaLines | null,
  data: { units: string[]; metadata: Record<string, unknown> }, yKey: number | null, weighted: boolean,
  bgAuto = false,
) {
  return {
    x, y, peaks: seedsFrom(peaks), model: opts.model,
    bg_degree: opts.bgDegree, constrain: opts.constrain, link_mode: opts.linkMode, ...ka,
    ...(bgAuto ? { bg_auto: true } : {}),
    ...weightingFields(weighted, data.units[yKey ?? 0], y, data.metadata),
  };
}

const BOUND_TEXT: Record<string, string> = {
  centre: "centre sits on its window edge",
  width: "width ended on its limit",
  height: "height fell to about zero: no peak was found here",
};

/** Row i of a joint fit is detected peak i (same order, same count); a result
 *  with a different count cannot be paired, so it gets no seed comparison.
 *  A peak the fit pushed onto a bound (centre, width, height ~ 0) is flagged by name. */
export function togetherReview(res: MultiFitResult, peaks: readonly Peak[], ka?: KaLines | null): PeakReview {
  const paired = res.peaks.length === peaks.length;
  const seeds = res.peaks.map((_, i) => (paired ? { center: peaks[i].center, fwhm: peaks[i].fwhm } : null));
  const base = reviewFit(seeds, res.peaks, { allConverged: res.converged ?? null, ka });
  // "overlaps a neighbour: try Fit all together" advises what was just done, so it is not a finding here.
  const rows: PeakFlag[][] = base.rows.map((all, i) => {
    const flags = all.filter((f) => f.kind !== "overlap");
    const hit = res.peaks[i].atBound;
    const extra = Array.isArray(hit) ? hit.filter((h): h is string => typeof h === "string" && h in BOUND_TEXT) : [];
    return extra.length === 0 ? flags : [...flags, { kind: "bound", text: extra.map((h) => BOUND_TEXT[h]).join(", and ") }];
  });
  return {
    fingerprint: fitFingerprint(res.peaks), rows, skipped: base.skipped,
    needReview: rows.filter((r) => r.length > 0).length + base.skipped.length,
  };
}
