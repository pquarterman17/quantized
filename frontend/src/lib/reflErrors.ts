// The two ways a fit's standard errors are written, and the one choice between them. Pure.
//
// "scaled": the least-squares covariance scaled by the reduced chi-squared (lmfit's convention; the default). A fit that
// does not describe the data gets larger errors for it.
// "refl1d": the covariance as refl1d reports it, not scaled (the engine's `stderr_unscaled`). With errors dR that are right
// it is what the scaled one tends to; with wrong ones it is the error the data's own bars promise.
// A fit saved before `stderr_unscaled` existed has none: under "refl1d" its errors read "not reported", never the scaled ones.

export type ErrorConvention = "scaled" | "refl1d";

export const ERROR_CONVENTIONS: readonly ErrorConvention[] = ["scaled", "refl1d"];

export const isErrorConvention = (v: unknown): v is ErrorConvention => v === "scaled" || v === "refl1d";

/** The short label of the choice, as the run options show it. */
export const ERROR_LABEL: Record<ErrorConvention, string> = {
  scaled: "scaled by χ²",
  refl1d: "as refl1d",
};

/** One sentence for Details, tooltips and reports: which errors these are. */
export const ERROR_SENTENCE: Record<ErrorConvention, string> = {
  scaled: "Errors are scaled by the reduced chi-squared (the least-squares covariance times it).",
  refl1d: "Errors are as refl1d reports them: the covariance of the data's own error bars, not scaled by the reduced chi-squared.",
};

/** The error of a fitted value under `convention`; null when it has none (or, as refl1d, the fit stored none). */
export function stderrOf(p: { stderr?: number | null; stderr_unscaled?: number | null }, convention: ErrorConvention): number | null {
  const v = convention === "refl1d" ? p.stderr_unscaled : p.stderr;
  return v == null || !Number.isFinite(v) ? null : v;
}
