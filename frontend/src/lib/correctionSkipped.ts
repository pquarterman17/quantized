// Lazy sibling of ./correctionRecorded (only the pipeline runner reads it).

import type { CorrectionParams } from "./correctionTypes";

/** Said in the step log when a replayed record divides by a mass or volume it never had. */
export function missingNormalisation(p: CorrectionParams): string | null {
  const key = p.momentUnit === "emu/g" ? "sampleMass" : p.momentUnit === "emu/cm³" || p.momentUnit === "kA/m" ? "sampleVolume" : null;
  return p.isMag && key && !((p[key] ?? 0) > 0) ? `${p.momentUnit} not applied: no ${key} was recorded` : null;
}
