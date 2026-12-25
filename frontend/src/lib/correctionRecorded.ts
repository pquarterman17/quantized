// Which columns a mass / volume normalisation applies to is `momentColumns` (backend calc/corrections_mag:
// "moment" by default, "all", or "recorded"). The app has no control that writes a moment unit, so every
// correction it sends or exports with `isMag` is a SAVED one, and replays as it was recorded.

import type { CorrectionParams } from "./correctionTypes";

// Spread order: an explicit `momentColumns` wins. Eager (lib/api imports it), so kept small.
export const recordedMagParams = <T extends object>(p: T): T =>
  (p as CorrectionParams).isMag ? { momentColumns: "recorded", ...p } : p;
