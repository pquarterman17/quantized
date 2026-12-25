// Peak analyzer step ② ▸ Advanced — the Peaks panel's detector settings
// (peaks/PeakFindAdvanced.tsx, loaded lazily: the disclosure is rarely
// opened) over the recipe's `find` section. The panel component edits a
// local draft and hands back a FULL `PeakFindParams` on "Find again" /
// "Defaults"; here that becomes the recipe's `find` (every field written, so
// a later "Defaults" really clears an earlier edit) and the find re-runs
// with exactly those settings — `runFind(params)`, because the hook's own
// closure still holds the pre-patch recipe in the same gesture. A saved
// recipe then carries the settings, and the batch runner's `recipeFind`
// (./recipeSteps) sends them too.
//
// `value` is memoized on `recipe.find` (a new object only when the recipe's
// find is patched): the panel resets its draft whenever `value` changes
// identity, so an unrelated re-render must not hand it a fresh object.

import { useMemo } from "react";

import { lazyRegion } from "../../../lib/lazyRegion";
import { DEFAULT_RECIPE } from "../../../lib/peakwizard";
import { DEFAULT_PEAK_FIND, type PeakFindParams } from "../peaks/peakFindParams";
import PeakPointSetting from "../peaks/PeakPointSetting";
import type { PeakWizardState } from "./usePeakWizard";

// "Defaults" restores the wizard's adaptive find (UX8-D), not the route's
// SNR 5 / 50 peaks / non-strict prominence that let noise through.
const WIZARD_DEFAULTS: PeakFindParams = { ...DEFAULT_PEAK_FIND, ...DEFAULT_RECIPE.find };

const PeakFindAdvanced = lazyRegion(() => import("../peaks/PeakFindAdvanced"), "Advanced");

export default function StepFindAdvanced({ w }: { w: PeakWizardState }) {
  const find = w.recipe.find;
  const value = useMemo<PeakFindParams>(() => ({ ...DEFAULT_PEAK_FIND, ...find }), [find]);
  const apply = (params: PeakFindParams) => {
    w.patchRecipe({ find: params });
    void w.runFind(params);
  };
  return (
    <>
      {/* Above Advanced: a user with dips has to find it. A change applies at once, as in the Peaks panel. */}
      <div data-enter="own">
        <PeakPointSetting point={value.point} used={w.direction} disabled={w.findBusy}
          onPoint={(point) => apply({ ...value, point })} />
      </div>
      <PeakFindAdvanced value={value} busy={w.findBusy} defaults={WIZARD_DEFAULTS} onApply={apply} />
    </>
  );
}
