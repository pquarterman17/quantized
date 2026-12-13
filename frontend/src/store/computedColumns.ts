// Worksheet computed-column authoring (addFormula/removeFormula/updateFormula)
// — extracted out of useApp.ts under the store-size ratchet
// (architecture.test.ts's STORE_PINS) exactly like store/corrections.ts /
// store/cellEdit.ts: useApp.ts sits AT its pin, so a self-contained feature's
// actions live here instead of inline. This slice owns no state of its own —
// `datasets` stays a plain field on the composed AppState — it mutates it
// through `set`/`get` the same way store/corrections.ts does.
//
// LIBRARY_WORKBOOK_UX_PLAN PR K (K1/K2/K4/K5b): every write here that would
// create or change a column→column dependency edge is checked with
// `lib/recalc.ts`'s `wouldCreateCycle` FIRST — a rejected write REFUSES via
// `setStatus` with zero mutation (no `recordHistory`, no `set()`). A column's
// `deps` (K1's `referencedColumns`) and its live `formulaErrors` (K5b) are
// captured on every write, not just at creation, so an edit that fixes (or
// breaks) a formula keeps both in sync.

import { applyFormulasWithErrors, baseColumns, channelLetter } from "../lib/formula";
import { EXTENSION_PENDING, formulaExtension, loadFormulaExtension, onFormulaExtension } from "../lib/formulaExt";
import { FIT_CALL_RE } from "../lib/fitCallPattern";
import type { DerivedSpec, SheetBinding } from "../lib/formulaTypes";
import type { ComputedColumn, DataStruct, Dataset } from "../lib/types";
import { LINKED_GRAPH_EDIT_NOTICE } from "../lib/rederived";
import { PROTECTED_NOTICE } from "../lib/sheetProtection";
import { moreActions } from "./moreActionsLazy";
import { createRemoveFormulaProxy } from "./removeFormulaLazy";
import { failWithRetry } from "./toasts";
import type { AppState } from "./useApp";

/** A live graph's sheet is rebuilt from its sources, so a formula column added
 *  or edited on it would be silently dropped at the next rebuild (lib/rederived.ts);
 *  a protected sheet (lib/sheetProtection.ts) refuses the same writes. */
export function refuseLinkedGraph(get: () => AppState, ds: Dataset): boolean {
  if (ds.linkedCurves == null && !ds.protectedSheet) return false;
  get().setStatus(ds.protectedSheet ? PROTECTED_NOTICE : LINKED_GRAPH_EDIT_NOTICE);
  return true;
}

export interface ComputedColumnsSlice {
  // Append a computed column (formula) to a dataset and evaluate it. The
  // column lands as the last column of `data` and recomputes whenever the
  // base changes. Strips the OLD computed columns first, then reapplies the
  // grown list. Returns false (zero mutation) when the formula's own
  // dependencies would create a cycle (K4) — the ONLY way that can happen
  // for a brand-new column is a direct self-reference, since a column's
  // channel-letter identity doesn't exist until this call assigns it.
  addFormula: (id: string, name: string, expr: string) => boolean;
  // Remove the computed column at `index` (in the formulas list). Strips the
  // OLD computed columns, then reapplies the shrunk list (NaN-stable indices).
  removeFormula: (id: string, index: number) => void;
  // Edit an existing computed column's name/expr/unit in place (K4's
  // "updateFormula" authoring path). A real cycle risk here (unlike
  // addFormula): a LATER column may already depend on this one, so widening
  // this column's own deps to reference that later column closes a loop.
  // `derived` (Set Column Values, G3): the derived spec to store, as given
  // (null: none) — instead of an edit dropping it. A range-only change keeps
  // the unit and σ link this way; an edit stores its re-derived unit.
  updateFormula: (id: string, index: number, patch: { name?: string; expr?: string; unit?: string; derived?: DerivedSpec | null }) => boolean;
}

type SliceSet = (partial: Partial<AppState> | ((s: AppState) => Partial<AppState>)) => void;
type SliceGet = () => AppState;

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

/** P2.5 fitted-value use: after `id`'s saved fit changed, OR an add/edit may
 *  have introduced a fit()/fitval() reference with no snapshot yet (finding
 *  4), re-resolve its columns' fitted values (store/derivedColumnRun, lazy —
 *  so it lands a tick later). Finding 8: skip the import entirely when
 *  nothing on `id` could need it, and report an import failure through the
 *  app's own status line instead of an unhandled rejection. */
export function refreshFitRefsLater(id: string, get: SliceGet): void {
  const formulas = get().datasets.find((d) => d.id === id)?.formulas;
  if (!formulas?.some((f) => f.derived?.fits?.length || FIT_CALL_RE.test(f.expr))) return;
  void import("./fitRefsRun")
    .then((m) => m.refreshFitRefsFor(id))
    .catch((e) => get().setStatus(`could not refresh fitted-value columns: ${e instanceof Error ? e.message : "error"}`, "danger"));
}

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

/** `d` with its computed columns re-evaluated (values + `formulaErrors`). */
export function recomputeFormulaData(d: Dataset): Dataset {
  return d.formulas ? { ...d, ...withRecomputedFormulas(baseColumns(d.data, d.formulas.length), d.formulas) } : d;
}

export function createComputedColumnsSlice(set: SliceSet, get: SliceGet): ComputedColumnsSlice {
  // The Origin-style formula syntax is a lazy chunk (lib/formulaExt.ts):
  // load it now, then recalculate any formula that needed it before it came.
  // `sheet("Name", A)` reads the worksheet a column is LINKED to, from the
  // store's live dataset list.
  onFormulaExtension({
    loaded: (m) => m.attachStore(() => get().datasets, (datasets) => set({ datasets }), () => get().namedRanges),
    // A chunk that would not download: say so once, with a way to retry; the
    // automatic retries (lib/formulaExt.ts) stay quiet.
    failed: (quiet) => {
      if (quiet) return;
      const msg = "The formula module didn't load, so Origin-style formulas (col(), A[i], cumsum, sheet(), text comparison, row statistics) can't be evaluated yet";
      failWithRetry(get().setStatus, msg, () => void loadFormulaExtension().catch(() => undefined));
    },
  });
  void loadFormulaExtension().catch(() => undefined);
  const lz = moreActions(set, get);
  return {
    // The add / edit bodies load on demand (bundle diet slice 40, store/computedColumnsRun.ts);
    // every caller imports store/moreActionsReady.ts, since each reads the boolean result.
    addFormula: lz.addFormula,
    updateFormula: lz.updateFormula,
    ...createRemoveFormulaProxy(set, get), // the removal body loads on demand (slice 35)
  };
}
