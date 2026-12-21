// The bodies of the two computed-column authoring actions that only lazy chunks
// call (bundle diet slice 40, `plans/BUNDLE_HEADROOM.md`), moved verbatim out of
// the entry chunk: add a column from a formula and edit one in place.
// store/moreActionsLazy.ts is the eager proxy; store/computedColumns.ts keeps the
// interface, the doc comments and every helper an eager module reads. Every
// caller reads the boolean result, so each imports `store/moreActionsReady.ts`
// for its effect: the bodies are in before the first call.
import { baseColumns, referencedColumns } from "../lib/formula";
import { formulaExtension } from "../lib/formulaExt";
import { lit } from "../lib/macro";
import { recalcNodes, wouldCreateCycle } from "../lib/recalc";
import type { ComputedColumn, Dataset } from "../lib/types";
import { formulaLetter, refreshFitRefsLater, refuseLinkedGraph, withRecomputedFormulas, type ComputedColumnsSlice } from "./computedColumns";
import { linkSheets } from "./computedColumnsHelpers";
import { resolvePendingEdit } from "./pendingEdit";
import type { AppState } from "./useApp";

type SliceSet = (partial: Partial<AppState> | ((s: AppState) => Partial<AppState>)) => void;
type SliceGet = () => AppState;

export type ComputedColumnsRun = Pick<ComputedColumnsSlice, "addFormula" | "updateFormula">;

/** `expr` with col("Long Name") stored as the column's letter
 *  (lib/formulaRefs.ts) — or null, with the reason in the status bar, when a
 *  name is ambiguous (zero mutation, like a refused cycle). */
function resolvedNames(expr: string, labels: readonly string[], get: SliceGet, props?: Dataset["columnProps"]): string | null {
  try {
    return formulaExtension()?.resolveColumnNames(expr, labels, props) ?? expr;
  } catch (e) {
    get().setStatus(e instanceof Error ? e.message : "formula error");
    return null;
  }
}

export function createComputedColumnsRun(set: SliceSet, get: SliceGet): ComputedColumnsRun {
  return {
    addFormula: (id, name, rawExpr) => {
      const ds = get().datasets.find((d) => d.id === id);
      if (!ds) return false;
      if (refuseLinkedGraph(get, ds)) return false;
      if (resolvePendingEdit(get, ds, "adding a column", () => get().addFormula(id, name, rawExpr))) return true;
      // col("Long Name") is stored as the column's letter (lib/formulaRefs.ts).
      const expr = resolvedNames(rawExpr, ds.data.labels, get, ds.columnProps);
      if (expr === null) return false;
      const target = formulaLetter(ds.data.labels.length, ds.formulas?.length ?? 0, ds.formulas?.length ?? 0);
      const linked = linkSheets(get, id, expr, undefined, undefined, target);
      if ("error" in linked) {
        get().setStatus(`Can't add column "${name}": ${linked.error}`, "danger");
        return false;
      }
      const deps = referencedColumns(expr).letters;
      for (const dep of deps) {
        const reason = wouldCreateCycle(get().datasets, {
          from: recalcNodes.column(id, dep),
          to: recalcNodes.column(id, target),
        });
        if (reason) {
          get().setStatus(`Can't add column "${name}": ${reason}`, "danger");
          return false;
        }
      }
      get().recordHistory("add column");
      set((s) => ({
        datasets: s.datasets.map((d) => {
          if (d.id !== id) return d;
          const base = baseColumns(d.data, d.formulas?.length ?? 0);
          const formulas: ComputedColumn[] = [...(d.formulas ?? []), { name, expr, deps, ...linked }];
          return { ...d, formulas, ...withRecomputedFormulas(base, formulas) };
        }),
      }));
      get().recordMacro(`Add column ${name}`, `qz.addColumn(${lit(name)}, ${lit(expr)})`, {
        kind: "expression",
        params: { name, expr },
      });
      get().touchDataset(id); // recalc graph (#1): data changed
      refreshFitRefsLater(id, get); // finding 4: resolve a bare fit()/fitval() from add
      return true;
    },
    updateFormula: (id, index, patch) => {
      const ds = get().datasets.find((d) => d.id === id);
      const current = ds?.formulas?.[index];
      if (!ds || !current) return false;
      if (refuseLinkedGraph(get, ds)) return false;
      if (ds.pending != null) {
        const requestedPatch = { ...patch };
        resolvePendingEdit(get, ds, "editing a column", () => get().updateFormula(id, index, requestedPatch));
        return true;
      }
      const name = patch.name?.trim() || current.name;
      const expr = patch.expr === undefined ? current.expr : resolvedNames(patch.expr, ds.data.labels, get, ds.columnProps);
      if (expr === null) return false;
      // An unchanged formula keeps its links; an edited one is re-linked,
      // each name it already used staying on the worksheet it was bound to.
      const target = formulaLetter(ds.data.labels.length, ds.formulas!.length, index);
      const linked = expr === current.expr ? { sheets: current.sheets, ranges: current.ranges } : linkSheets(get, id, expr, current.sheets, current.ranges, target);
      if ("error" in linked) {
        get().setStatus(`Can't update column "${current.name}": ${linked.error}`, "danger");
        return false;
      }
      // P2.5: an auto-derived unit, the σ link and the notes describe the OLD
      // formula, so an expr edit drops them (unlinking a σ derived from this
      // column, lib/formula.ts) and keeps only the fitted-value snapshots. A
      // typed unit is no longer an automatic one.
      const edited = expr !== current.expr;
      const d0 = current.derived;
      const unit = patch.unit ?? (edited && d0?.unitAuto ? undefined : current.unit);
      const derived = patch.derived !== undefined ? patch.derived || undefined : edited ? d0?.fits && { fits: d0.fits } : patch.unit && d0 ? { ...d0, unitAuto: undefined } : d0;
      const deps = referencedColumns(expr).letters;
      for (const dep of deps) {
        const reason = wouldCreateCycle(get().datasets, {
          from: recalcNodes.column(id, dep),
          to: recalcNodes.column(id, target),
        });
        if (reason) {
          get().setStatus(`Can't update column "${current.name}": ${reason}`, "danger");
          return false;
        }
      }
      get().recordHistory("edit column");
      const renamed = name !== current.name;
      set((s) => ({
        datasets: s.datasets.map((d) => {
          if (d.id !== id || !d.formulas) return d;
          const base = baseColumns(d.data, d.formulas.length);
          let formulas = d.formulas.map((f, i): ComputedColumn =>
            // A metadata factor (P2.5) stays one while only its name/unit change.
            i === index
              ? { name, expr, ...(unit ? { unit } : {}), deps, ...(f.factor && !edited ? { factor: f.factor } : {}), ...(derived ? { derived } : {}), ...linked }
              : f,
          );
          // Finding 9: renaming EITHER end of a σ pair used to permanently
          // break the by-name link (lib/formula.ts's stale-σ check) since
          // nothing followed the rename into the OTHER column's
          // derived.sigma/sigmaOf.name. Carry it across the rename here —
          // the link only actually breaks on a real edit/removal, which
          // already clears `derived` for an expr edit, above).
          if (renamed) {
            formulas = formulas.map((f) => {
              if (f.derived?.sigmaOf?.name === current.name) return { ...f, derived: { ...f.derived, sigmaOf: { ...f.derived.sigmaOf, name } } };
              if (f.derived?.sigma === current.name) return { ...f, derived: { ...f.derived, sigma: name } };
              return f;
            });
          }
          return { ...d, formulas, ...withRecomputedFormulas(base, formulas) };
        }),
      }));
      get().recordMacro(`Edit column ${name}`, `qz.editColumn(${lit(name)}, ${lit(expr)})`, {
        kind: "expression",
        params: { name, expr },
      });
      get().touchDataset(id); // recalc graph (#1): data changed
      refreshFitRefsLater(id, get); // finding 4: resolve a newly introduced fit()/fitval()
      return true;
    },
  };
}
