// How wide a recipe's input was. A formula column lands after EVERY column of its sheet and later steps address it by
// position, so a recipe that reads a column it added is right only on a file as wide as the recording one.
//
// A recipe saved now records the width when it matters (`fullWidth`, lib/recipeExpect.ts) and a file of another width is
// laid out like the recording. An OLDER one does not say. What its steps address still bounds the width: a step that
// reads position c after k added columns needs an input of at least c - k + 1 columns, and a position the recipe did not
// list among its input columns lies past them, so the input had at most c. A width outside the bounds is refused; so is
// one inside them when more than one is possible, because the step would then read another added column with no error,
// unless the user asked to match by position (they vouch for the layout). Positions an older recipe never listed
// (`UNLISTED`, and every step after a transform) may be the file's own column: those runs go on, with a note. Mirrored
// by src/quantized/recipe_layout.py; both are held to lib/__fixtures__/recipeRules.json. Pure.

import type { PipelineStep } from "./pipeline";
import { addedNames, columnSteps, derivesOutput, inputColumnRefs, type RecipeExpectations } from "./recipeExpect";

/** [fewest, most (null: not known), the position a step reads (0-based) that may be an added column]. */
export type WidthBounds = [number, number | null, number];

/** Recipes this old never listed the columns of these three as input columns. */
const UNLISTED = new Set(["fillmissing", "standardize", "dedupe"]);

/** The bounds of the recording input's width, or null when it does not matter (or was recorded). */
export function widthBounds(steps: readonly PipelineStep[], expects: RecipeExpectations): WidthBounds | null {
  if (expects.fullWidth) return null;
  const added = new Set<string>();
  let lo = expects.columns.length;
  let hi: number | null = null;
  let past: number | null = null;
  let onInput = true; // the older recipes listed only what the steps up to the first derived sheet read
  for (const s of columnSteps(steps)) {
    const listed = onInput && !(s.kind === "transform" && UNLISTED.has(String(s.params.op)));
    for (const c of inputColumnRefs([s]).cols) {
      lo = Math.max(lo, c - added.size + 1);
      if (c < expects.columns.length || !added.size) continue;
      past = Math.min(past ?? c, c);
      if (listed) hi = Math.min(hi ?? c, c);
    }
    addedNames(s).forEach((n) => added.add(n));
    if (derivesOutput(s)) onInput = false;
  }
  return past === null ? null : [lo, hi, past];
}

/** Why an input of `width` columns cannot run, or null (the module doc). */
export function widthRefusal(bounds: WidthBounds | null, width: number, byPosition: boolean): string | null {
  if (!bounds) return null;
  const [lo, hi, past] = bounds;
  if (width < lo || (hi !== null && width > hi)) {
    return `a step reads column ${past + 1}, which was a column the recipe adds; with this file's ${width} column${width === 1 ? "" : "s"} it would read another one. Save the recipe again to run it on files of another width`;
  }
  return hi === null || lo === hi || byPosition ? null
    : `a step reads column ${past + 1}, which may be a column the recipe adds, and this recipe does not say how many columns its file had. Save the recipe again, or match columns by position if this file is laid out like the recording`;
}

/** Said when the run goes on although the position may be the file's own column or an added one, or null. */
export const widthNote = (bounds: WidthBounds | null, byPosition: boolean): string | null =>
  bounds && (bounds[1] === null || (byPosition && bounds[0] !== bounds[1]))
    ? `a step reads column ${bounds[2] + 1}, which may be a column the recipe adds: this recipe does not say how many columns its file had, so this file must have as many`
    : null;
