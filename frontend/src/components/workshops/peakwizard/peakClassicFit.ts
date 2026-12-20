// The Peak analyzer's classic engine: one simultaneous /api/peaks/fit-multi over the included candidates
// on the corrected trace. Split out of usePeakWizard (module ceiling). Dips (`direction` "down") are seeded
// with their negative heights, as the route wants them.

import { fitMultiPeak } from "../../../lib/api/peaks";
import { directionField, type PeakDirection } from "../../../lib/peakDirection";
import type { PeakRecipe } from "../../../lib/peakwizard";
import type { MultiFitResult } from "../../../lib/types";

export function runClassicFit(
  x: number[], y: number[], seeds: readonly { center: number; fwhm: number; height: number }[],
  model: PeakRecipe["model"], direction: PeakDirection,
): Promise<MultiFitResult> {
  return fitMultiPeak({
    x,
    y,
    peaks: seeds.map((s) => ({ center: s.center, fwhm: s.fwhm, height: s.height })),
    model: model.shape,
    bg_degree: model.bgDegree,
    constrain: model.constrain,
    link_mode: model.linkMode,
    ...directionField(direction),
  });
}
