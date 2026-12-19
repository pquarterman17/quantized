// The Peak analyzer model fit's verdict on its own result, in the words "Fit all together" uses
// (lib/peakFitReview): which peaks the fit moved off their seed, made implausibly wide, or pushed onto a limit.
// "converged" alone says the optimiser stopped, not that every peak is still the peak that was found (La2NiO4: a
// 0.3-wide peak at 53.6 deg ended 85 deg wide on its width limit and was reported "converged"). Pure.

import type { PeakModelFitResponse } from "../../../lib/api/peaks";
import { reviewFit, type PeakFlag } from "../../../lib/peakFitReview";
import type { FittedPeak } from "../../../lib/types";
import type { ModelParam } from "./peakModelParams";

export interface FitSeed { center: number; fwhm: number }

/** Each peak's start centre and width, read from the parameter table that was sent. */
export function seedsOf(params: readonly Pick<ModelParam, "name" | "value">[], n: number): (FitSeed | null)[] {
  const v = new Map(params.map((p) => [p.name, p.value]));
  return Array.from({ length: n }, (_, i) => {
    const center = v.get(`p${i}.center`);
    const fwhm = v.get(`p${i}.fwhm`);
    return typeof center === "number" && typeof fwhm === "number" ? { center, fwhm } : null;
  });
}

const LIMIT_TEXT: Record<string, string> = {
  center: "centre sits on its limit",
  width: "width ended on its limit",
  height: "height fell to zero: no peak was found here",
};

export interface ModelFitReview {
  /** Flags per peak (index = peak). */
  rows: PeakFlag[][];
  /** 1-based numbers of the peaks that need review. */
  peaks: number[];
}

/** The peaks of a model fit that need a second look. `seeds[i]` is peak i's start (null: unknown). */
export function modelFitReview(r: PeakModelFitResponse, seeds: readonly (FitSeed | null)[]): ModelFitReview {
  const fitted = r.peaks.map((p) => ({ center: p.center ?? NaN, fwhm: p.fwhm ?? NaN })) as unknown as FittedPeak[];
  const base = reviewFit(seeds, fitted, { allConverged: r.success });
  const atLimit = new Map<number, Set<string>>();
  for (const p of r.parameters) {
    const m = /^p(\d+)\.(center|height|fwhm\w*)$/.exec(p.name);
    if (!m || !p.at_bound) continue;
    const k = Number(m[1]);
    const kind = m[2] === "center" ? "center" : m[2] === "height" ? "height" : "width";
    atLimit.set(k, (atLimit.get(k) ?? new Set()).add(kind));
  }
  const rows = base.rows.map((all, k) => {
    // "overlaps a neighbour: try Fit all together" and a failed-to-converge line say nothing about THIS peak.
    const flags = all.filter((f) => f.kind !== "overlap" && f.kind !== "unconverged");
    const hit = [...(atLimit.get(k) ?? [])];
    return hit.length ? [...flags, { kind: "bound" as const, text: hit.map((h) => LIMIT_TEXT[h]).join(", and ") }] : flags;
  });
  return { rows, peaks: rows.flatMap((f, i) => (f.length ? [i + 1] : [])) };
}

/** "peaks 7, 9" for the verdict line. */
export function peakList(peaks: readonly number[]): string {
  const shown = peaks.slice(0, 6).join(", ");
  return `${peaks.length === 1 ? "peak" : "peaks"} ${shown}${peaks.length > 6 ? ` and ${peaks.length - 6} more` : ""}`;
}
