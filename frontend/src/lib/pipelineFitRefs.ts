// Fitted-value references (`fit("Model", "p")`, `fit("Model").p`) in an exported script.
//
// The app resolves each reference to a number held in a snapshot of the dataset's saved fit
// (lib/derivedFitRefs.ts, `derived.fits`) when the column is created. The exported script has no fit
// to read, so the recorded step keeps that snapshot and the exporter writes each reference as its
// number: the script then evaluates the same text the app evaluated, with the same constants.
// `fitval("Model", expr)` evaluates the fitted MODEL at an expression: the step also keeps the model's formula
// and the script writes the evaluation out (lib/pipelineFitval.ts). Anything not resolvable (no snapshot, a missing fit, an unknown
// parameter, a non-finite number) is refused too: fail closed.

import { FIT_CALL_RE } from "./fitCallPattern";
import type { FitRefSnapshot } from "./formulaTypes";
import { expandFitval } from "./pipelineFitval";
import type { PipelineStep } from "./pipelineStep";
import type { Dataset } from "./types";

/** The part of a snapshot the script needs (what the recorded step keeps). */
export type KeptFit = Pick<FitRefSnapshot, "model" | "paramNames" | "params" | "expr">;

export const FIT_REF = FIT_CALL_RE;

/** `fit("M", "p")` and `fit("M").p`; a model or parameter name with a quote or backslash is left for the refusal below. */
const FIT_CALL = /\bfit\s*\(\s*"([^"\\]*)"\s*(?:,\s*"([^"\\]*)"\s*\)|\)\s*\.\s*([A-Za-z_][A-Za-z0-9_]*))/g;

/** The kept snapshot of the fits `expr` reads, or undefined when it reads none. The model's formula is kept only
 *  when `expr` calls fitval() (the one reader of it), so a fit()-only step keeps exactly what it always did. */
export function keptFits(fits: readonly FitRefSnapshot[] | undefined, expr?: string): KeptFit[] | undefined {
  const withModel = expr !== undefined && /\bfitval\s*\(/.test(expr);
  const kept = (fits ?? []).filter((f) => !f.missing).map((f) => ({ model: f.model, paramNames: [...f.paramNames], params: [...f.params], ...(withModel && f.expr ? { expr: f.expr } : {}) }));
  return kept.length ? kept : undefined;
}

/** A loaded step whose kept fit numbers differ from the numbers a same-named column holds now (a refit in a
 *  session that did not track it, e.g. an older release that kept the step's params but not this check):
 *  the numbers are dropped and the step marked, so the script refuses it. Fail closed. */
export function dropStaleFitSteps(steps: PipelineStep[], datasets: readonly Dataset[]): PipelineStep[] {
  return steps.map((s) => {
    const kept = s.params.fits;
    if (!kept) return s;
    const now = datasets.flatMap((d) => d.formulas ?? []).filter((f) => f.name === s.params.name && f.derived?.fits);
    if (!now.some((f) => JSON.stringify(keptFits(f.derived?.fits, f.expr)) !== JSON.stringify(kept))) return s;
    const { fits: _fits, ...rest } = s.params;
    return { ...s, params: { ...rest, fitsStale: true } };
  });
}

/** `expr` with every fit parameter reference written as its number, or why it cannot be. */
export function inlineFitConstants(expr: string, fits: unknown): { expr: string } | { problem: string } {
  if (!FIT_REF.test(expr)) return { expr };
  const list = Array.isArray(fits) ? (fits as KeptFit[]) : undefined;
  if (!list) return { problem: "it reads a fitted value, fit(), and the step did not keep the fit's numbers (it was recorded before they were kept); delete the column and add it again to export it" };
  const expanded = expandFitval(expr, list);
  if ("problem" in expanded) return expanded;
  let problem: string | null = null;
  const out = expanded.expr.replace(FIT_CALL, (_all, model: string, quoted: string | undefined, bare: string | undefined) => {
    const param = quoted ?? bare ?? "";
    const snap = list.find((f) => f.model === model);
    const i = snap ? snap.paramNames.indexOf(param) : -1;
    const v = snap?.params[i >= 0 ? i : /^p\d+$/.test(param) ? Number(param.slice(1)) : -1];
    if (typeof v !== "number" || !Number.isFinite(v)) {
      problem ??= `fit "${model}" has no usable value for "${param}" in the numbers the step kept`;
      return _all;
    }
    return v < 0 ? `(${v})` : String(v); // the parser has no unsigned literal after an operator: (-1.5)
  });
  if (problem) return { problem };
  return FIT_REF.test(out) ? { problem: "it reads a fitted value in a form the script cannot write as a number (a model name with a quote)" } : { expr: out };
}
