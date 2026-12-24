// Which columns a mass / volume normalisation applies to is `momentColumns` (backend calc/corrections_mag:
// "moment" by default, "all", or "recorded"). The app has no control that writes a moment unit, so every
// correction it sends or exports with `isMag` is a SAVED one, and replays as it was recorded.

import type { CorrectionParams } from "./correctionTypes";

export function recordedMagParams<T extends object>(p: T): T {
  const c = p as CorrectionParams;
  return c.isMag && c.momentColumns === undefined ? { ...p, momentColumns: "recorded" } : p;
}

/** Said in the step log when a replayed record divides by a mass or volume it never had. */
export function missingNormalisation(p: CorrectionParams): string | null {
  const key = p.momentUnit === "emu/g" ? "sampleMass" : p.momentUnit === "emu/cm³" || p.momentUnit === "kA/m" ? "sampleVolume" : null;
  return p.isMag && key && !((p[key] ?? 0) > 0) ? `${p.momentUnit} not applied: no ${key} was recorded` : null;
}
