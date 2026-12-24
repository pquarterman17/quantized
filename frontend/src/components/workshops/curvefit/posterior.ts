// The posterior sample of a finished Curve Fit, the pure half: what to send for
// that fit (or why it cannot be sampled), and the samples as a dataset.

import type { PosteriorRequest, PosteriorResponse } from "../../../lib/api/posterior";
import type { CalcResult, DataStruct, FitSpec } from "../../../lib/types";
import type { FittedData } from "../../../store/curveFitSession";

export interface PosteriorSettings {
  steps: number;
  burnIn: number;
}

/** The request sampling exactly this fit: its points, holds, bounds and weighting. */
export function posteriorRequest(
  model: string,
  result: CalcResult,
  fit: FittedData,
  spec: FitSpec | null | undefined,
  s: PosteriorSettings,
): { request: PosteriorRequest } | { problem: string } {
  const params = result.params as unknown;
  if (!Array.isArray(params) || !params.every((v) => typeof v === "number" && Number.isFinite(v))) {
    return { problem: "Fit first: the fitted parameters are the chain's starting point." };
  }
  if (result.constraints) return { problem: "The sampler cannot keep ties. Fit without ties to sample the posterior." };
  if (result.smearing) return { problem: "The sampler does not smear the model by the resolution column, so it cannot sample this fit." };
  if (!(Number.isInteger(s.steps) && s.steps >= 100 && s.steps <= 200_000)) return { problem: "Steps must be between 100 and 200000." };
  if (!(Number.isInteger(s.burnIn) && s.burnIn >= 0 && s.burnIn < s.steps)) return { problem: "Burn-in must be 0 or more and less than the steps." };
  let dy = fit.dy ?? null;
  if (!dy && fit.weights) {
    if (!fit.weights.every((w) => w > 0)) return { problem: "A zero weight has no uncertainty to sample with. Fit with positive weights." };
    dy = fit.weights.map((w) => 1 / Math.sqrt(w));
  }
  const same = spec && spec.model === model && spec.yKey === fit.yKey ? spec : null;
  return {
    request: {
      model,
      p0: params as number[],
      x: fit.x,
      y: fit.y,
      ...(dy ? { dy: dy.map(Math.abs) } : {}),
      ...(fit.fixed ? { fixed: fit.fixed } : {}),
      ...(same?.lower ? { lower: same.lower } : {}),
      ...(same?.upper ? { upper: same.upper } : {}),
      num_steps: s.steps,
      burn_in: s.burnIn,
      seed: 0,
      proposal: "covariance",
      scale_dy: fit.scaleErrors !== false,
      max_samples: 2000,
    },
  };
}

/** The draws as a worksheet: one row per draw, one column per sampled parameter. */
export function posteriorStruct(r: PosteriorResponse, provenance: Record<string, unknown>): DataStruct {
  const cols = r.paramNames.map((_, i) => i).filter((i) => r.free[i]);
  return {
    time: r.samples.map((_, k) => k + 1),
    values: r.samples.map((row) => cols.map((i) => row[i]!)),
    labels: cols.map((i) => r.paramNames[i]!),
    units: cols.map(() => ""),
    metadata: {
      source: "posterior",
      x_column_name: "Draw",
      x_column_unit: "",
      posterior: {
        ...provenance,
        acceptance: r.accept_rate,
        warnings: r.warnings,
        intervals: cols.map((i) => ({ name: r.paramNames[i], median: r.posterior_median[i], ci68: [r.ci68Low[i], r.ci68High[i]], ci95: [r.ci95Low[i], r.ci95High[i]] })),
      },
    },
  };
}
