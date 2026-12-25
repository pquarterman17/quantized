// Which parameters of a finished fit the data does not determine (pure).
//
// A fit with more parameters than the data supports (a bi-exponential on one
// exponential) still "converges" with a good R²; the extra parameters run to
// zero or to astronomically large values with errors to match. Printed as
// A₂ = (0.0 ± 1.6)×10⁹ they read as results. This is the one place that says
// which parameters those are, so the panel, the status line, the graph label
// and the graph table all agree.
//
// A parameter is NOT DETERMINED when its error is both far larger than the
// value (more than ten times) and far larger than the data's own range (more
// than ten times the span of y, or, with no span, a factor of 1e4 over the
// value). The second test keeps an honest "0.0 ± 0.02" offset out of it: a
// value consistent with zero is a result, an error a billion times the signal
// is not. Two free parameters almost perfectly correlated (|r| > 0.9999) with
// a relative error above 1 are reported as correlated pairs.

export interface IllDetermined {
  /** Indices of the parameters the data does not determine. */
  undetermined: number[];
  /** Free parameter pairs the data cannot tell apart, with their correlation. */
  pairs: { i: number; j: number; r: number }[];
}

const REL_FAR = 10;
const ABS_FAR = 10;
const REL_NO_SCALE = 1e4;
const PAIR_R = 0.9999;

const fin = (v: unknown): v is number => typeof v === "number" && Number.isFinite(v);

/** Span of the fitted y values, or null when there is none to compare with. */
export function dataSpan(y: readonly number[] | undefined | null): number | null {
  if (!y || y.length === 0) return null;
  let lo = Infinity;
  let hi = -Infinity;
  for (const v of y) if (fin(v)) { lo = Math.min(lo, v); hi = Math.max(hi, v); }
  return hi > lo ? hi - lo : null;
}

/** The held mask with the tied parameters in it: a tie is exactly correlated with its source by construction, which says nothing about the data. */
export function heldOrTied(fixed: readonly boolean[] | undefined, constraints: unknown): readonly boolean[] | undefined {
  if (!Array.isArray(constraints)) return fixed;
  return constraints.map((c, i) => fixed?.[i] === true || (typeof c === "string" && c !== ""));
}

export function illDetermined(
  params: readonly unknown[],
  errors: readonly unknown[],
  covar: unknown,
  fixed: readonly boolean[] | undefined,
  span: number | null,
): IllDetermined {
  const undetermined: number[] = [];
  const rel = (k: number): number => {
    const v = params[k];
    const e = errors[k];
    return fin(v) && fin(e) && e > 0 ? e / Math.max(Math.abs(v), Number.MIN_VALUE) : 0;
  };
  params.forEach((v, k) => {
    const e = errors[k];
    if (fixed?.[k] === true || !fin(v) || !fin(e) || e <= 0) return;
    const far = span === null ? rel(k) > REL_NO_SCALE : rel(k) > REL_FAR && e > ABS_FAR * span;
    if (far) undetermined.push(k);
  });
  const pairs: IllDetermined["pairs"] = [];
  const c = Array.isArray(covar) ? (covar as unknown[]) : null;
  if (c) {
    for (let i = 0; i < params.length; i++) {
      for (let j = i + 1; j < params.length; j++) {
        if (fixed?.[i] === true || fixed?.[j] === true || undetermined.includes(i) || undetermined.includes(j)) continue;
        const ri = Array.isArray(c[i]) ? (c[i] as unknown[]) : null;
        const rj = Array.isArray(c[j]) ? (c[j] as unknown[]) : null;
        const cij = ri?.[j], cii = ri?.[i], cjj = rj?.[j];
        if (!fin(cij) || !fin(cii) || !fin(cjj) || cii <= 0 || cjj <= 0) continue;
        const r = cij / Math.sqrt(cii * cjj);
        if (Math.abs(r) > PAIR_R && (rel(i) > 1 || rel(j) > 1)) pairs.push({ i, j, r });
      }
    }
  }
  return { undetermined, pairs };
}

/** The plain-language sentence for the panel and status line, or null. */
export function illDeterminedMessage(names: readonly string[], ill: IllDetermined): string | null {
  const nm = (k: number) => names[k] ?? `p${k}`;
  const parts: string[] = [];
  if (ill.undetermined.length > 0) {
    const list = ill.undetermined.map(nm).join(", ");
    parts.push(`${list} ${ill.undetermined.length === 1 ? "is" : "are"} not determined by these data (the uncertainty is far larger than the value); try a model with fewer parameters`);
  }
  for (const p of ill.pairs) {
    parts.push(`${nm(p.i)} and ${nm(p.j)} are almost perfectly correlated (r = ${p.r.toFixed(5)}); the data cannot separate them`);
  }
  return parts.length ? `${parts.join("; ")}.` : null;
}
