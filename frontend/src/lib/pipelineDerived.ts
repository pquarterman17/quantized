// Which derived columns (Set Column Values, the worksheet ƒx bar: a step
// recorded with `derived: true`, store/derivedColumnRun.ts) the exported Python
// script can reproduce, and what it carries for them.
//
// "Derived" adds three things to a plain formula column, and only the first
// two are values-neutral:
//   - a UNIT, worked out by the app from the operands' units (lib/derivedUnits).
//     The script cannot redo that algebra, so the app records the unit it
//     computed (`unit`, with the formula it was computed for, `unitExpr`) and
//     the script writes it with `qz.add_formula_columns`' `{"unit": ...}` form;
//   - fitted-value references, fit("Model", "p"): a snapshot of a fit held in
//     the app. The step keeps the snapshot's numbers and the script writes each
//     reference as its number (lib/pipelineFitRefs.ts); fitval(), which runs the
//     fitted model, stays app-only, with its reason;
//   - a propagated σ column (`propagate`): its first-order, uncorrelated σ is
//     itself an ordinary formula over the input and error columns
//     (lib/derivedPropagate.ts), so the step keeps its text and unit and the
//     script adds it as a second formula column: the same evaluator, the same
//     numbers as the app. A step recorded before that text was kept stays app-only.
// Fail closed: a step recorded before the unit was kept says so and is not run.

import { headlessFormulaProblem } from "./formulaHeadless";
import { inlineFitConstants } from "./pipelineFitRefs";
import type { PipelineStep } from "./pipelineStep";

export interface DerivedExport {
  /** Why the step cannot be exported. */
  unmapped?: string;
  /** The unit the script writes ("" for none). */
  unit?: string;
  /** A comment line for the script. */
  note?: string;
  /** The formula the script writes: the recorded one with each fit() parameter as its number. */
  expr?: string;
  /** The propagated σ column the script adds after the value column. */
  sigma?: { name: string; expr: string; unit: string };
}

/** What the exporter does with a derived step (see the module doc). */
export function derivedExport(p: PipelineStep["params"]): DerivedExport {
  const sigma = p.propagate === true ? sigmaOf(p) : undefined;
  if (p.propagate === true && !sigma) return { unmapped: "it was recorded before its propagated error formula was kept, so the script cannot add the error column" };
  if (p.fitsStale === true) return { unmapped: "the fit changed since this step was recorded, so the numbers it read are out of date; re-add the column" };
  const value = typeof p.expr === "string" ? inlineFitConstants(p.expr, p.fits) : undefined;
  if (value && "problem" in value) return { unmapped: value.problem };
  const sigmaFit = sigma ? inlineFitConstants(sigma.expr, p.fits) : undefined;
  if (sigmaFit && "problem" in sigmaFit) return { unmapped: `its propagated error column: ${sigmaFit.problem}` };
  const sigmaProblem = sigmaFit && "expr" in sigmaFit ? headlessFormulaProblem(sigmaFit.expr) : null;
  if (sigmaProblem) return { unmapped: `its propagated error formula ${JSON.stringify(sigma?.expr)} is evaluated only in the app: ${sigmaProblem}` };
  if (typeof p.unit !== "string") return { unmapped: "it was recorded before its unit was kept, so the script cannot say which unit the app gave it" };
  if (p.unitExpr !== p.expr) return { unmapped: "its formula was edited after the app worked out its unit" };
  return {
    unit: p.unit,
    ...(value && "expr" in value && value.expr !== p.expr ? { expr: value.expr } : {}),
    ...(p.allowUnitMismatch === true ? { note: "the app added this column WITHOUT a unit: its operands' units contradicted each other" } : {}),
    ...(sigma ? { sigma: { ...sigma, expr: sigmaFit && "expr" in sigmaFit ? sigmaFit.expr : sigma.expr } } : {}),
  };
}

/** What the script writes for a derived column: a `formulas.append(...)` argument per column, the value then its
 *  propagated σ, each with the name it adds; a `note` entry is a comment line. */
export function formulaAppends(name: unknown, expr: unknown, d: DerivedExport | null, p: Record<string, unknown> = {}): { entry?: string; name?: string; note?: string }[] {
  const out: { entry?: string; name?: string; note?: string }[] = [];
  if (d?.note) out.push({ note: d.note });
  // A √Y error: as the app's Run pipeline, the counting time of the file being run, not the recorded one.
  const entry = p.errorSource === "sqrt" && typeof p.errorOf === "string"
    ? `(${JSON.stringify(name)}, qz.sqrt_error_formula(data, ${JSON.stringify(p.errorOf)}) or ${JSON.stringify(expr)})`
    : formulaEntry(name, expr, d);
  out.push({ entry, ...(typeof name === "string" ? { name } : {}) });
  if (d?.sigma) {
    out.push({ note: "its propagated error column (first-order, uncorrelated): an ordinary formula over the inputs and their error columns" });
    out.push({ entry: formulaEntry(d.sigma.name, d.sigma.expr, { unit: d.sigma.unit }), name: d.sigma.name });
  }
  return out;
}

/** The recorded σ column (name, formula, unit), or undefined for a step that kept none of them. */
function sigmaOf(p: PipelineStep["params"]): DerivedExport["sigma"] {
  const { sigmaName: name, sigmaExpr: expr, sigmaUnit: unit } = p;
  return typeof name === "string" && name !== "" && typeof expr === "string" && expr !== "" && typeof unit === "string" ? { name, expr, unit } : undefined;
}

/** The Python for one `formulas.append(...)` argument: a (name, expression) pair, or, for a column that has a
 *  unit, the `{"name", "expr", "unit"}` form `qz.add_formula_columns` reads. (A JSON string is a Python one.) */
export function formulaEntry(name: unknown, expr: unknown, d: DerivedExport | null): string {
  const [n, e] = [JSON.stringify(name), JSON.stringify(expr)];
  return d?.unit ? `{"name": ${n}, "expr": ${e}, "unit": ${JSON.stringify(d.unit)}}` : `(${n}, ${e})`;
}
