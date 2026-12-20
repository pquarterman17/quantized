// What a reader must know before using a Williamson-Hall size and strain. The section and the batch say the same.

import type { WilliamsonHallResult } from "./reductionTypes";

export function williamsonHallWarnings(
  peaks: readonly { fwhm: number }[], output: WilliamsonHallResult, instrumentalBroadeningDeg: number,
): string[] {
  const warnings: string[] = [];
  if (peaks.length === 2) warnings.push("Only two peaks were fitted; R² cannot assess model adequacy.");
  if (output.r2 < 0.8) warnings.push("R² is below 0.8; inspect phase mixing and peak choices.");
  if (output.microstrain < 0) warnings.push("Microstrain is negative.");
  if (output.grain_size_nm == null || !Number.isFinite(output.grain_size_nm)) {
    warnings.push("Crystallite size is undefined because the fitted intercept is not positive.");
  }
  if (output.warnings) {
    // The fit itself counted the clamped widths (squared width below 1e-16 rad^2): its sentence is the one to show.
    warnings.push(...output.warnings);
  } else {
    const clamped = instrumentalBroadeningDeg > 0 ? peaks.filter((row) => row.fwhm <= instrumentalBroadeningDeg).length : 0;
    if (clamped) warnings.push(`${clamped} peak width${clamped === 1 ? " was" : "s were"} clamped by the instrument correction.`);
  }
  return warnings;
}

/** With no instrument width entered, part of each measured width is the instrument's and the size comes out too small. */
export const NO_INSTRUMENT_WIDTH = "No instrument broadening is removed, so the size is a lower limit.";
