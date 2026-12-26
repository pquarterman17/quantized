// The half of store/computedColumns.ts that only lazy action bodies call:
// re-evaluating a dataset's formula columns (bundle diet).

import { applyFormulasWithErrors, baseColumns, channelLetter } from "../lib/formula";
import { LINKED_GRAPH_EDIT_NOTICE } from "../lib/rederived";
import { PROTECTED_NOTICE } from "../lib/sheetProtection";
import type { ComputedColumn, DataStruct, Dataset } from "../lib/types";
import type { AppState } from "./useApp";

/** A live graph's sheet is rebuilt from its sources, so a formula column added
 *  or edited on it would be silently dropped at the next rebuild (lib/rederived.ts);
 *  a protected sheet (lib/sheetProtection.ts) refuses the same writes. */
export function refuseLinkedGraph(get: () => AppState, ds: Dataset): boolean {
  if (ds.linkedCurves == null && !ds.protectedSheet) return false;
  get().setStatus(ds.protectedSheet ? PROTECTED_NOTICE : LINKED_GRAPH_EDIT_NOTICE);
  return true;
}

/** The channel letter a dataset's `index`-th formula occupies (LIBRARY_
 *  WORKBOOK_UX_PLAN PR K): formulas are appended positionally after every
 *  base column, in list order — see `lib/formula.ts`'s module header.
 *  Exported for tests: the cycle check resolves deps by LETTER, not by a
 *  formula's display `name`, so a regression test must compute the real
 *  letter a new/edited column will occupy rather than guess. */
export function formulaLetter(baseLabelCount: number, formulaCount: number, index: number): string {
  const baseCount = Math.max(0, baseLabelCount - formulaCount);
  return channelLetter(baseCount + index);
}

/** Recompute a dataset's `data` + `formulaErrors` from a freshly-built
 *  formula list, given its (already stripped) base columns — the one place
 *  this slice folds both together so they can never disagree. Exported for
 *  store/recode.ts (J2): committing a recode column appends to `formulas`
 *  the SAME way addFormula does, so it reuses this instead of re-deriving
 *  the pair by hand. */
export function withRecomputedFormulas(
  base: DataStruct,
  formulas: ComputedColumn[],
): { data: DataStruct; formulaErrors: Record<string, string> | undefined } {
  const { data, errors } = applyFormulasWithErrors(base, formulas);
  return { data, formulaErrors: Object.keys(errors).length ? errors : undefined };
}

/** `d` with its computed columns re-evaluated (values + `formulaErrors`). */
export function recomputeFormulaData(d: Dataset): Dataset {
  return d.formulas ? { ...d, ...withRecomputedFormulas(baseColumns(d.data, d.formulas.length), d.formulas) } : d;
}
