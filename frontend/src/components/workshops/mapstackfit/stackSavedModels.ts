// Map stack fit: Curve Fit's saved equations, offered read-only in the Model picker.
// The library is `lib/fitmodels` (what Curve Fit's "save as named model" writes);
// nothing here writes to it. Picking one fills the equation box with its text, so the
// stack fit checks and runs it exactly like a typed equation, and seeds the Start /
// bounds rows with the values it was saved with (blank stays blank = automatic).

import type { CustomFitModel } from "../../../lib/fitmodels";
import type { ParamRow } from "./stackForm";

export const SAVED_PREFIX = "__saved__:";

export const savedOptions = (models: readonly CustomFitModel[]): { value: string; label: string }[] =>
  models.map((m) => ({ value: SAVED_PREFIX + m.name, label: `Saved equation: ${m.name}` }));

const text = (v: number | null | undefined): string => (v === null || v === undefined ? "" : String(v));

/** The rows for `names`: the saved model's starts and bounds when it has the SAME
 *  parameters in the same order, else blank rows. Held is never saved, so never set. */
export function seedRows(saved: CustomFitModel | null, names: readonly string[]): ParamRow[] {
  const same = saved !== null && saved.params.length === names.length && saved.params.every((p, i) => p === names[i]);
  return names.map((_, i) => ({
    start: same ? text(saved.guesses[i]) : "",
    lower: same ? text(saved.lower[i]) : "",
    upper: same ? text(saved.upper[i]) : "",
    fixed: false,
  }));
}
