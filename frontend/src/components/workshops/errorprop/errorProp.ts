// Error propagation, the pure half: the typed rows, the request they make, the
// quantities a saved fit offers, and the result as a Library dataset.

import type { PropagateRequest, PropagateResponse } from "../../../lib/api/errorPropagation";
import type { Dataset, DataStruct } from "../../../lib/types";

export interface QuantityRow {
  /** Stable React key. */
  key: number;
  name: string;
  value: string;
  error: string;
  unit: string;
  /** The fitted parameter's own name, when `name` had to be spelled differently. */
  from?: string;
  /** The dataset whose saved fit supplied the value and uncertainty. */
  fit?: string;
}

export interface Form {
  expression: string;
  rows: QuantityRow[];
  method: "linear" | "montecarlo";
  resultName: string;
  resultUnit: string;
}

let nextKey = 0;
export const quantity = (name = "", value = "", error = "", unit = ""): QuantityRow => ({ key: ++nextKey, name, value, error, unit });

export const emptyForm = (): Form => ({
  expression: "V / I",
  rows: [quantity("V", "", "", "V"), quantity("I", "", "", "A")],
  method: "linear",
  resultName: "R",
  resultUnit: "Ω",
});

const num = (s: string) => (s.trim() === "" ? Number.NaN : Number(s));

/** The request, or why the rows cannot make one. A blank uncertainty is 0 (an exact number). */
export function toRequest(f: Form): { request: PropagateRequest } | { problem: string } {
  if (!f.expression.trim()) return { problem: "Enter an expression." };
  if (f.rows.length === 0) return { problem: "Add at least one quantity." };
  const quantities: PropagateRequest["quantities"] = [];
  for (const [i, r] of f.rows.entries()) {
    const name = r.name.trim();
    if (!name) return { problem: `Quantity ${i + 1} needs a name.` };
    const value = num(r.value);
    if (!Number.isFinite(value)) return { problem: `${name}: enter a value.` };
    const error = r.error.trim() === "" ? 0 : num(r.error);
    if (!(Number.isFinite(error) && error >= 0)) return { problem: `${name}: the uncertainty must be 0 or positive.` };
    quantities.push({ name, value, error });
  }
  return { request: { expression: f.expression.trim(), quantities, method: f.method } };
}

const GREEK = Object.fromEntries(
  "α alpha β beta γ gamma δ delta ε epsilon ζ zeta η eta θ theta ι iota κ kappa λ lambda μ mu ν nu ξ xi ο omicron π pi ρ rho ς sigma σ sigma τ tau υ upsilon φ phi χ chi ψ psi ω omega Γ Gamma Δ Delta Θ Theta Λ Lambda Ξ Xi Π Pi Σ Sigma Φ Phi Ψ Psi Ω Omega"
    .split(" ")
    .flatMap((w, i, all) => (i % 2 === 0 ? [[w, all[i + 1]!]] : [])),
);

/** `raw` as a name an expression can use (τ₁ → tau1), not one already in `used`. */
function identifier(raw: string, index: number, used: Set<string>): string {
  const spelled = [...raw.normalize("NFKD").replace(/\p{M}/gu, "")].map((c) => GREEK[c] ?? c).join("");
  const clean = spelled.replace(/[^A-Za-z0-9_]+/g, "_").replace(/_+$/, "");
  const base = /^[A-Za-z]/.test(clean) ? clean : `p${index + 1}`;
  let name = base;
  for (let n = 2; used.has(name); n++) name = `${base}_${n}`;
  used.add(name);
  return name;
}

/** The saved curve fit's parameters that carry an error, as quantities. */
export function fitQuantities(ds: Dataset | null | undefined, names: readonly string[]): QuantityRow[] {
  const spec = ds?.fitSpec;
  if (!spec?.params) return [];
  const used = new Set<string>();
  return spec.params.flatMap((v, i) => {
    const e = spec.errors?.[i];
    if (!Number.isFinite(v)) return [];
    const raw = names[i] ?? `p${i + 1}`;
    const row = quantity(identifier(raw, i, used), String(v), typeof e === "number" && Number.isFinite(e) ? String(e) : "");
    return [{ ...row, fit: ds!.id, ...(row.name === raw ? {} : { from: raw }) }];
  });
}

export const CORRELATED_WARNING =
  "Parameters from one fit are correlated; this uncertainty ignores that and can be far too large or too small.";

/** Whether the expression combines two or more uncertain parameters of one
 *  saved fit: they are propagated as independent, which they are not (a saved
 *  fit keeps no covariance). */
export function ignoresFitCorrelation(f: Form): boolean {
  const used = new Set(f.expression.match(/[A-Za-z_][A-Za-z0-9_]*/g) ?? []);
  const fits = f.rows.flatMap((r) => (r.fit && used.has(r.name.trim()) && num(r.error) > 0 ? [r.fit] : []));
  return new Set(fits).size < fits.length;
}

/** One row holding the result; the inputs and the expression ride in the metadata, which is what reloads the form. */
export function errorPropStruct(f: Form, r: PropagateResponse): DataStruct {
  const name = f.resultName.trim() || "result";
  return {
    time: [1],
    values: [[r.value, r.error]],
    labels: [name, `${name} ± SE`],
    units: [f.resultUnit, f.resultUnit],
    metadata: {
      source: "error-propagation",
      x_column_name: "row",
      x_column_unit: "",
      errorPropagation: {
        expression: f.expression,
        method: f.method,
        resultName: f.resultName,
        resultUnit: f.resultUnit,
        quantities: f.rows.map(({ name: n, value, error, unit, from, fit }) => ({ name: n, value, error, unit, ...(from ? { from } : {}), ...(fit ? { fit } : {}) })),
        ...(ignoresFitCorrelation(f) ? { warning: CORRELATED_WARNING } : {}),
        ci: r.ci,
        contributions: r.contributions,
      },
    },
  };
}

/** The form a saved result was computed from, or null when `ds` is not one. */
export function formFromDataset(ds: Dataset | null | undefined): Form | null {
  const rec = ds?.data.metadata?.["errorPropagation"] as Record<string, unknown> | undefined;
  if (!rec || typeof rec["expression"] !== "string" || !Array.isArray(rec["quantities"])) return null;
  const text = (v: unknown) => (typeof v === "string" ? v : "");
  return {
    expression: rec["expression"],
    method: rec["method"] === "montecarlo" ? "montecarlo" : "linear",
    resultName: text(rec["resultName"]),
    resultUnit: text(rec["resultUnit"]),
    rows: (rec["quantities"] as Record<string, unknown>[]).map((q) => ({ ...quantity(text(q?.["name"]), text(q?.["value"]), text(q?.["error"]), text(q?.["unit"])), ...(text(q?.["from"]) ? { from: text(q["from"]) } : {}), ...(text(q?.["fit"]) ? { fit: text(q["fit"]) } : {}) })),
  };
}
