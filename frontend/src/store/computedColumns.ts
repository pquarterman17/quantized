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

import { loadFormulaExtension, onFormulaExtension } from "../lib/formulaExt";
import { FIT_CALL_RE } from "../lib/fitCallPattern";
import type { DerivedSpec } from "../lib/formulaTypes";
import { moreActions } from "./moreActionsLazy";
import { createRemoveFormulaProxy } from "./removeFormulaLazy";
import { failWithRetry } from "./toasts";
import type { AppState } from "./useApp";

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
export type SliceGet = () => AppState;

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

// `refuseLinkedGraph`, `formulaLetter`, `withRecomputedFormulas`, `recomputeFormulaData` live in ./computedColumnsData.ts: no eager module uses them.
export * from "./computedColumnsData";
