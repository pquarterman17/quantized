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

/** The saved curve fit's parameters that carry an error, as quantities. */
export function fitQuantities(ds: Dataset | null | undefined, names: readonly string[]): QuantityRow[] {
  const spec = ds?.fitSpec;
  if (!spec?.params) return [];
  return spec.params.flatMap((v, i) => {
    const e = spec.errors?.[i];
    if (!Number.isFinite(v)) return [];
    const name = (names[i] ?? `p${i + 1}`).replace(/[^A-Za-z0-9_]/g, "_").replace(/^[^A-Za-z]+/, "") || `p${i + 1}`;
    return [quantity(name, String(v), typeof e === "number" && Number.isFinite(e) ? String(e) : "")];
  });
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
        quantities: f.rows.map(({ name: n, value, error, unit }) => ({ name: n, value, error, unit })),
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
    rows: (rec["quantities"] as Record<string, unknown>[]).map((q) => quantity(text(q?.["name"]), text(q?.["value"]), text(q?.["error"]), text(q?.["unit"]))),
  };
}
