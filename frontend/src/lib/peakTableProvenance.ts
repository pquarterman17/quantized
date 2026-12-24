// The optional provenance fields of a saved peak table (polished-fit quality, model-fit record), read back
// from a `.dwk`. Split out of peakTable.ts for its module ceiling; the code is unchanged.

import type { PeakTableProvenance } from "./peakTable";

const num = (v: unknown): number | null => (typeof v === "number" && Number.isFinite(v) ? v : null);
const str = (v: unknown): string => (typeof v === "string" ? v : "");

/** The background's evaluation frame (`MultiFitResult.bgCoeffsScaled`), copied only when complete. */
export function bgFrame(p: object): { xCenter?: number; xScale?: number; bgCoeffsScaled?: number[] } {
  const { xCenter, xScale, bgCoeffsScaled: c } = p as Record<string, unknown>;
  const [x0, s] = [num(xCenter), num(xScale)];
  if (x0 === null || !s || !Array.isArray(c) || !c.length || !c.every((v) => num(v) !== null)) return {};
  return { xCenter: x0, xScale: s, bgCoeffsScaled: [...(c as number[])] };
}

/** The polished-fit quality fields, only for a record that has them. */
export function polishedProvenance(p: Record<string, unknown>): Partial<PeakTableProvenance> {
  if (typeof p.solver !== "string" || !p.solver) return {};
  return {
    solver: p.solver,
    ...(typeof p.converged === "boolean" ? { converged: p.converged } : {}),
    noiseSigma: num(p.noiseSigma),
    ...(p.weighting === "counts" || p.weighting === "counts-relative" ? { weighting: p.weighting } : {}),
    ...(p.bgAuto === true ? { bgAuto: true } : {}),
  };
}

/** The model-fit provenance fields, only for a record that claims them. */
export function modelFitProvenance(p: Record<string, unknown>): Partial<PeakTableProvenance> {
  if (p.producer !== "model_fit") return {};
  return {
    producer: "model_fit",
    engine: str(p.engine),
    recipe: str(p.recipe) || null,
    objective: p.objective === "chi2" ? "chi2" : "ssr",
    ssr: num(p.ssr),
    chi2: num(p.chi2),
    background: str(p.background),
    warnings: Array.isArray(p.warnings) ? p.warnings.filter((w): w is string => typeof w === "string") : [],
  };
}

