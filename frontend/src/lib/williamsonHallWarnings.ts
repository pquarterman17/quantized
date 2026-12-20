// What a reader must know before using a Williamson-Hall size and strain. The section and the batch say the same.

import type { WilliamsonHallResult } from "./reductionTypes";

/** A fitted peak this many times wider than the median of the others is flagged: it is usually a merged pair
 *  or a fit that took in background, and it pulls the line (S19: one at 1.09 deg among widths of 0.10 to 0.24). */
export const WIDE_PEAK_RATIO = 4;

function median(v: readonly number[]): number {
  const s = [...v].sort((a, b) => a - b);
  const m = s.length >> 1;
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
}

/** Peaks far wider than the rest, named. They are never dropped: the user decides. */
export function wideWidthWarnings(peaks: readonly { fwhm: number; twoTheta?: number }[]): string[] {
  const usable = peaks.filter((p) => Number.isFinite(p.fwhm) && p.fwhm > 0);
  if (usable.length < 3) return [];
  const out: string[] = [];
  for (const [i, p] of usable.entries()) {
    const others = median(usable.filter((_, j) => j !== i).map((q) => q.fwhm));
    if (others > 0 && p.fwhm >= WIDE_PEAK_RATIO * others) {
      const where = p.twoTheta === undefined ? "A peak" : `The peak at ${Number(p.twoTheta.toFixed(2))}°`;
      out.push(`${where} is ${Number(p.fwhm.toPrecision(3))}° wide, ${Math.round(p.fwhm / others)} times the median of the others (${Number(others.toPrecision(2))}°). It is in the fit; check it, or leave it out with the 2θ window.`);
    }
  }
  return out;
}

export function williamsonHallWarnings(
  peaks: readonly { fwhm: number; twoTheta?: number }[], output: WilliamsonHallResult, instrumentalBroadeningDeg: number,
): string[] {
  const warnings: string[] = [];
  if (peaks.length === 2) warnings.push("Only two peaks were fitted; R² cannot assess model adequacy.");
  if (output.r2 < 0.8) warnings.push("R² is below 0.8; inspect phase mixing and peak choices.");
  if (output.microstrain < 0) warnings.push("Microstrain is negative.");
  if (output.grain_size_nm == null || !Number.isFinite(output.grain_size_nm)) {
    warnings.push("Crystallite size is undefined because the fitted intercept is not positive.");
  }
  warnings.push(...wideWidthWarnings(peaks));
  if (output.warnings) {
    // The fit itself counted the clamped widths (squared width below 1e-16 rad^2): its sentence is the one to show.
    warnings.push(...output.warnings);
  } else {
    const clamped = instrumentalBroadeningDeg > 0 ? peaks.filter((row) => row.fwhm <= instrumentalBroadeningDeg).length : 0;
    if (clamped) warnings.push(`${clamped} peak width${clamped === 1 ? " was" : "s were"} clamped by the instrument correction.`);
  }
  return warnings;
}

/** How an entered instrument width is used: the model is a choice, and it is right for one profile shape only. */
export const INSTRUMENT_IN_QUADRATURE =
  "The instrument width is taken off in quadrature (measured width squared minus instrument width squared). That is right for Gaussian peaks; for Lorentzian peaks it takes off too little, so the size reads too small.";

/** With no instrument width entered, part of each measured width is the instrument's and the size comes out too small. */
export const NO_INSTRUMENT_WIDTH = "No instrument broadening is removed, so the size is a lower limit.";
