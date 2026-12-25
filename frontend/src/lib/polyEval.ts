// Evaluating a `/api/stats/regression` polynomial. The x-basis `coeffs` are for
// display: for offset x (years, timestamps) their terms cancel and the sum is
// wrong, so the curve is rebuilt in u = (x - xCenter) / xScale when the
// response carries it, and checked against the server's `yFit`.

import type { CalcResult } from "./types";

/** Allowed mismatch with `yFit`, as a fraction of the fitted values' span. */
const TOLERANCE = 1e-6;

const numbers = (value: unknown): number[] | null =>
  Array.isArray(value) && value.length > 0 && value.every((v) => typeof v === "number" && Number.isFinite(v))
    ? (value as number[]) : null;

const horner = (coeffs: readonly number[], t: number): number => coeffs.reduceRight((sum, c) => sum * t + c, 0);

export interface ScaledPolynomial { centre: number; scale: number; coeffs: number[] }

export function scaledPolynomial(regression: CalcResult): ScaledPolynomial | null {
  const coeffs = numbers(regression.coeffsScaled);
  const { xCenter: centre, xScale: scale } = regression;
  return coeffs && typeof centre === "number" && Number.isFinite(centre) && typeof scale === "number" && Number.isFinite(scale) && scale !== 0
    ? { centre, scale, coeffs } : null;
}

/** The fitted polynomial as a function of x, or null without coefficients. */
export function regressionPredictor(regression: CalcResult): ((x: number) => number) | null {
  const scaled = scaledPolynomial(regression);
  if (scaled) return (x) => horner(scaled.coeffs, (x - scaled.centre) / scaled.scale);
  const coeffs = numbers(regression.coeffs);
  return coeffs ? (x) => horner(coeffs, x) : null;
}

/** Whether `predict` gives back the server's `yFit` at the fitted x. True when there is no `yFit` to compare. */
export function reproducesFit(predict: (x: number) => number, x: readonly number[], regression: CalcResult): boolean {
  const yFit = numbers(regression.yFit);
  if (!yFit) return true;
  const span = yFit.reduce((hi, v) => Math.max(hi, v), -Infinity) - yFit.reduce((lo, v) => Math.min(lo, v), Infinity);
  const allowed = TOLERANCE * (span || Math.abs(yFit[0]) || 1);
  return yFit.every((fitted, i) => i >= x.length || Math.abs(predict(x[i]) - fitted) <= allowed);
}

/** When the listed powers-of-x coefficients cannot rebuild the curve: the form that does, else null. */
export function scaledFormNeeded(x: readonly number[], regression: CalcResult): ScaledPolynomial | null {
  const coeffs = numbers(regression.coeffs);
  if (!coeffs || reproducesFit((v) => horner(coeffs, v), x, regression)) return null;
  return scaledPolynomial(regression);
}

const term = (base: string, k: number): string => (k === 0 ? "c0" : k === 1 ? `c1*${base}` : `c${k}*${base}^${k}`);

/** A fitted polynomial (coefficients low to high) as a fit equation and its parameters: powers of x, or powers of
 *  (x - centre) / scale when powers of x cannot rebuild the fit. Null without finite coefficients. */
export function polynomialEquation(x: readonly number[], fit: CalcResult): { equation: string; params: number[] } | null {
  const coeffs = numbers(fit.coefficients);
  if (!coeffs) return null;
  const form = scaledFormNeeded(x, { ...fit, coeffs });
  const base = form ? `((x - (${form.centre}))/(${form.scale}))` : "x";
  const params = form ? form.coeffs : coeffs;
  return { equation: params.map((_, k) => term(base, k)).join(" + "), params };
}

/** The `u` form written out, for a user to copy. */
export const scaledFormula = (f: ScaledPolynomial): string =>
  `y = ${f.coeffs.map((c, i) => `(${String(c)})${i ? `*u^${i}` : ""}`).join(" + ")}, with u = (x - ${String(f.centre)}) / ${String(f.scale)}`;
