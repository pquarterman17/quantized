// The subset range a Peak analyzer recipe carries (decision 6: a saved result records the range it used, and any
// replay uses the recorded one). A recipe is saved WITH the range the window held (X values, or worksheet rows), and
// applying it puts that range back through the shared predicate, refusing with the reason when it no longer fits.
// Optional and absent for the whole data, so a recipe saved before this loads, runs and re-saves exactly as it did.
// The recipe's own `range` (the step-1 fit window the batch also reads) is a separate, older field. Pure.

import { recordedRange, type RecordedRange } from "./analysisRangeReplay";
import type { PeakRecipe } from "./peakwizard";

export type RecipeSubset = RecordedRange;

const pair = (value: unknown, integers: boolean): boolean =>
  Array.isArray(value) && value.length === 2 && value.every((n) => typeof n === "number" && Number.isFinite(n) && (!integers || (Number.isInteger(n) && n >= 0)));

/** A recipe's stored or imported `subset`, rebuilt from its known fields: undefined when absent. Throws a message when it is
 *  present but malformed (the storage boundary skips the recipe with it, the file boundary refuses the file). */
export function parseRecipeSubset(value: unknown): RecipeSubset | undefined {
  if (value === undefined) return undefined;
  if (typeof value !== "object" || value === null || Array.isArray(value)) throw new Error("subset: not an object");
  const { x, rows } = value as { x?: unknown; rows?: unknown };
  if (x !== undefined && !pair(x, false)) throw new Error("subset.x: needs two finite numbers");
  if (rows !== undefined && !pair(rows, true)) throw new Error("subset.rows: needs two row numbers");
  const out = recordedRange(value);
  if (!out) throw new Error("subset: needs an X range or a row range");
  return out;
}

/** Why a batch cannot apply the recipe's subset, or null. Row numbers mean different points on each worksheet, so a
 *  recipe saved over rows runs one worksheet at a time (the wizard), never as a batch. */
export function recipeSubsetBatchBlock(recipe: Pick<PeakRecipe, "name" | "subset">): string | null {
  const rows = recipe.subset?.rows;
  return rows
    ? `recipe "${recipe.name}" was saved over rows ${rows[0] + 1} – ${rows[1] + 1}; row numbers mean different points on each worksheet, so a batch cannot apply them. Save the recipe over an X range, or on the whole data`
    : null;
}

/** The X window a batch reads for `recipe`: its fit range narrowed by the saved subset's X range (ends included). */
export function recipeWindow(recipe: Pick<PeakRecipe, "range" | "subset">): { lo: number | null; hi: number | null } {
  const sub = recipe.subset?.x;
  const lo = sub ? (recipe.range.lo === null ? sub[0] : Math.max(recipe.range.lo, sub[0])) : recipe.range.lo;
  const hi = sub ? (recipe.range.hi === null ? sub[1] : Math.min(recipe.range.hi, sub[1])) : recipe.range.hi;
  return { lo, hi };
}
