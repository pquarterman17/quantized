// The Peak analyzer's recipes and the subset range (decision 6). A recipe is saved with the range the window holds, and
// applying one puts that range back through the shared predicate (lib/analysisRangeReplay), refusing with the reason when
// it no longer fits the worksheet: a recipe never runs on the whole data in place of a range it carries. A recipe saved
// on the whole data carries none, and applying it leaves the window's range alone.

import { analysisRangeReplay } from "../../../lib/analysisRangeReplay";
import { fitRangeRecord, fitRangeShapeRefusal } from "../../../lib/analysisRangeRule";
import { MIN_PEAK_POINTS } from "../../../lib/peakRangeReplay";
import type { RecipeSubset } from "../../../lib/peakRecipeRange";
import type { PeakRecipe } from "../../../lib/peakwizard";
import type { Dataset } from "../../../lib/types";
import { toolSelectionOf, useAnalysisSelection } from "../../../store/analysisSelection";
import { WIZARD_RANGE_NOUN, type WizardSubset } from "./wizardSegment";

export const WIZARD_TOOL = "peakwizard";

/** The subset to save with a recipe, or why the recipe cannot be saved (picked rows are not a window a recipe can carry). */
export function subsetForSave(active: Dataset | null, subset: WizardSubset | null): { ok: true; subset?: RecipeSubset } | { ok: false; reason: string } {
  if (!subset) return { ok: true };
  if (subset.rowIds !== null) return { ok: false, reason: "the window reads selected rows, which a recipe cannot carry. Use a Rows or X range, or Whole data." };
  const why = active ? fitRangeShapeRefusal(subset, active.data.time.length, WIZARD_RANGE_NOUN) : null;
  if (why) return { ok: false, reason: why };
  return { ok: true, subset: fitRangeRecord(subset) };
}

/** Put `recipe`'s subset on the window's own range for `active`. Null when nothing is wrong (applied, or the recipe carries none),
 *  else the reason it was refused; a refused recipe is not applied at all. `xKey`: the X column the wizard reads. */
export function applyRecipeSubset(recipe: Pick<PeakRecipe, "subset">, active: Dataset | null, xKey: number | null): string | null {
  if (!recipe.subset) return null;
  if (!active) return `This recipe carries a ${WIZARD_RANGE_NOUN}: open a worksheet to apply it to.`;
  const verdict = analysisRangeReplay(active, recipe.subset, xKey, { noun: WIZARD_RANGE_NOUN, min: MIN_PEAK_POINTS });
  if (!verdict.ok) return verdict.reason;
  const state = useAnalysisSelection.getState();
  if (!toolSelectionOf(state, WIZARD_TOOL)?.items.some((item) => item.datasetId === active.id)) return `The ${WIZARD_RANGE_NOUN} of this worksheet is not ready yet: try again.`;
  state.updateItem(active.id, verdict.patch, WIZARD_TOOL);
  return null;
}
