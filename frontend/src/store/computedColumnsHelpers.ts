// Computed-column helpers only the lazy column and formula runs call. Split out of `computedColumns.ts` to keep them out of the entry chunk.

import { EXTENSION_PENDING, formulaExtension } from "../lib/formulaExt";
import type { SheetBinding } from "../lib/formulaTypes";
import type { ComputedColumn, DataStruct } from "../lib/types";
import { withRecomputedFormulas, type SliceGet } from "./computedColumns";

/** The worksheets `expr`'s `sheet("Name", …)` calls are linked to (by id —
 *  lib/sheetRefs.ts), or why the formula must be refused: an unknown or
 *  ambiguous name, a worksheet reading itself, one that has not loaded its
 *  full data, or a link that would close a circle of worksheets. `sheets` is
 *  undefined when the formula reads no other worksheet. */
export function linkSheets(
  get: SliceGet,
  id: string,
  expr: string,
  prior?: readonly SheetBinding[],
  priorRanges?: readonly SheetBinding[],
  target?: string,
): { sheets: SheetBinding[] | undefined; ranges?: SheetBinding[] } | { error: string } {
  if (!/\b(sheet|rng)\s*\(/.test(expr)) return { sheets: undefined };
  const ext = formulaExtension();
  return ext ? ext.linkSheets(expr, get().datasets, id, prior, priorRanges, target) : { error: EXTENSION_PENDING };
}

/** `withRecomputedFormulas`, plus `forced` merged in (winning over whatever
 *  `lib/formula.ts`'s own evaluation independently produced) — `removeFormula`
 *  (DEFECT A, Sol audit P1-3) uses this so a forced "references removed
 *  column X" message is never masked by a generic "unknown variable" one. */
export function withRecomputedFormulasAnd(
  base: DataStruct,
  formulas: ComputedColumn[],
  forced: Record<string, string>,
): { data: DataStruct; formulaErrors: Record<string, string> | undefined } {
  const recomputed = withRecomputedFormulas(base, formulas);
  if (!Object.keys(forced).length) return recomputed;
  return { data: recomputed.data, formulaErrors: { ...(recomputed.formulaErrors ?? {}), ...forced } };
}
