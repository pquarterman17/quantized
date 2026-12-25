// /api/reflectivity/* wrappers — split out of lib/api.ts (R8 bundle-diet
// pass, 2026-08-23; see api/reference.ts's header for why): its one
// consumer is the lazy reflectivity workshop. NOT re-exported by
// lib/api.ts; useReflectivity.ts imports directly from this path.

import { getJSON, postJSON } from "./http";
import type { SldPreset } from "../types";
import type { components } from "./schema";

/** Material SLD presets for building reflectivity models. */
export function reflPresets(): Promise<{ presets: SldPreset[] }> {
  return getJSON("/api/reflectivity/presets");
}

/** A layer row: [thickness Å, SLD_real Å⁻², SLD_imag Å⁻², roughness Å]. */
export type ReflLayer = [number, number, number, number];

/** Simulate specular reflectivity R(Q) from a layer stack (Parratt recursion). */
export function reflSimulate(body: {
  layers: ReflLayer[];
  q_min?: number;
  q_max?: number;
  n_points?: number;
  roughness?: boolean;
  scale?: number;
  background?: number;
  resolution?: number | null;
  /** Repeat blocks of the layer rows (`calc/refl_repeat.py`); rows are written out `count` times. */
  repeats?: components["schemas"]["SimRepeat"][];
}): Promise<{ q: number[]; r: (number | null)[] }> {
  return postJSON("/api/reflectivity/simulate", body);
}

/** Compute the SLD(z) depth profile for a layer stack (error-function interfaces). */
export function reflSldProfile(body: {
  layers: ReflLayer[];
  n_points?: number;
  padding?: number;
  repeats?: components["schemas"]["SimRepeat"][];
}): Promise<{ z: number[]; sld: (number | null)[] }> {
  return postJSON("/api/reflectivity/sld-profile", body);
}

/** Spline knot interpolation for a graded SLD layer (calc.sld.spline_sld). */
export type SplineMethod = "pchip" | "spline" | "makima" | "linear";

/** Graded SLD(z) from spline knots, plus its microslab stack (`layers`: an
 *  ambient row, one [t, sld, 0, 0] slab per grid step, a substrate row). */
export function reflSplineSld(body: components["schemas"]["SplineSldRequest"]): Promise<{
  z: number[];
  sld: (number | null)[];
  layers: (number | null)[][];
}> {
  return postJSON("/api/reflectivity/spline-sld", body);
}

// ── fit a layer model to measured data (P2.2) ───────────────────────────────

/** Request body for POST /api/reflectivity/fit (generated from the route's
 *  pydantic models in routes/reflectivity.py). */
export type ReflFitRequest = components["schemas"]["ReflFitRequest"];
export type ReflFitChannel = components["schemas"]["ReflFitChannel"];
export type ReflFitParameter = components["schemas"]["ReflFitParameter"];

/** One fitted parameter. `stderr` is null when the parameter was fixed, ended
 *  on a bound, or is not determined by the data (calc/refl_fit.py). */
export interface ReflFitParamResult {
  name: string;
  value: number;
  stderr: number | null;
  /** The same error without the reduced chi-squared scaling (refl1d's convention); absent in fits saved before it existed. */
  stderr_unscaled?: number | null;
  vary: boolean;
  tie: string | null;
  at_bound: boolean;
  /** The data do not determine it (its error would exceed its allowed range, or it is
   *  degenerate with others): no error is reported and the other errors were computed with it
   *  held (calc/refl_errors.py). Absent in fits saved before this field existed. */
  not_determined?: boolean;
  /** Set by an expression (a derived value): it has no error bar of its own. Absent when the fit used none. */
  derived?: boolean | null;
  /** The expression a derived value was set to. */
  expr?: string | null;
}

/** One channel's fitted points — only the points the fit used, in row order. */
export interface ReflFitCurve {
  label: string;
  spin: "+" | "-" | "+-" | "-+" | null;
  q: number[];
  r: number[];
  dr: number[] | null;
  model: (number | null)[];
  residual: (number | null)[];
  /** The sample whose stack this curve was fitted against ("S1".."S8"); absent on older fits. */
  set?: string | null;
  /** This curve's own chi-squared (dr weighting only) and point count; absent on older fits. */
  chi2?: number | null;
  n_points?: number | null;
}

/** One sample's magnetic depth profile (calc/refl_magnetic_profile.py). */
export interface ReflMagneticProfile {
  set?: string | null;
  /** A mixture of two stacks: the stack and its share of the area ("stack 2 · 25.0 %"). */
  stack?: string;
  z: number[];
  nuclear: (number | null)[];
  magnetic: (number | null)[];
  angle: (number | null)[];
}

/** The fit response. The route's OpenAPI response is an untyped dict, so this
 *  mirrors `fit_reflectivity`'s return value by hand. `dr` weighting reports
 *  `chi2`/`reduced_chi2`; `log` weighting reports `sum_sq_log`/
 *  `reduced_sum_sq_log` and leaves the chi-square fields null. */
export interface ReflFitResult {
  parameters: ReflFitParamResult[];
  free: string[];
  correlation: (number | null)[][];
  chi2: number | null;
  reduced_chi2: number | null;
  sum_sq_log: number | null;
  reduced_sum_sq_log: number | null;
  n_points: number;
  n_free: number;
  success: boolean;
  message: string;
  n_evaluations: number;
  weighting: "dr" | "log";
  curves: ReflFitCurve[];
  /** `stack` names the stack and its share of the area in a mixture of two stacks. */
  sld_profiles: { spin: "+" | "-" | "+-" | "-+" | null; stack?: string; set?: string | null; z: number[]; sld: (number | null)[] }[];
  /** A tilted or spin-flip model only: nuclear SLD, magnetic SLD and the magnetisation angle
   *  (degrees from the guide field, null where a layer is not magnetic) against depth. */
  magnetic_profiles?: ReflMagneticProfile[];
  /** Present when the fit was a mixture of two stacks (calc/refl_mixture.py). */
  mixture?: { fraction: number; stderr: number | null; stacks: [string, string] };
  warnings: string[];
  /** Does the model describe the data (calc/refl_fit_verdict.py)? `success`
   *  only says the optimiser stopped normally. Absent on a fit saved before it existed. */
  verdict?: ReflFitVerdict;
  /** Present when "try several starting points" ran (calc/refl_multistart.py). */
  multistart?: ReflMultistart;
  /** Present when fringe seeding or global search ran (calc/refl_strategy.py). */
  strategy?: ReflStrategy;
}

export interface ReflStrategy {
  method: "fringe seed" | "global search";
  message: string;
  seconds: number;
  seeded_from_fringes?: boolean;
}

/** The judgement of one fit. `unchecked`: no real uncertainties (log weighting),
 *  so no chi-squared exists to judge. `limit` is the reduced chi-squared above
 *  which the status is `poor` (upper-tail probability `p_poor`, 1 %). */
export interface ReflFitVerdict {
  status: "good" | "poor" | "unchecked";
  reduced_chi2: number | null;
  dof: number;
  p_value: number | null;
  limit: number;
  p_poor: number;
  advise_multistart: boolean;
  message: string;
  advice: string | null;
}

/** One distinct minimum a multi-start run found. `equivalent`: the data cannot
 *  reject it against the best (delta chi-squared within `equivalent_delta`). */
export interface ReflMultistartSolution {
  objective: number;
  reduced: number;
  delta_chi2: number;
  hits: number;
  equivalent: boolean;
  parameters: Record<string, number>;
}

export interface ReflMultistart {
  starts: number;
  completed: number;
  seed: number;
  best_hits: number;
  equivalent_delta: number;
  ambiguous: boolean;
  solutions: ReflMultistartSolution[];
}

/** What `POST /evaluate` returns: the model at the request's values, shaped like a fit's curves and profiles. It is a
 *  starting model, not a fit: no errors, no verdict. `reduced_chi2` is null unless the weighting is "dr". */
export type ReflEvaluateResult = Pick<
  ReflFitResult,
  "curves" | "sld_profiles" | "magnetic_profiles" | "weighting" | "n_points" | "chi2" | "reduced_chi2" | "sum_sq_log" | "reduced_sum_sq_log" | "warnings"
>;

/** The model of a fit request at its given values with nothing varied (`calc.refl_fit.evaluate_reflectivity`). `signal`
 *  aborts the request. A model a fit would refuse rejects with the fit's sentence. */
export function reflEvaluate(body: ReflFitRequest, signal?: AbortSignal): Promise<ReflEvaluateResult> {
  return postJSON("/api/reflectivity/evaluate", body, signal);
}

/** Fit the layer model to one or more measured curves, as a job-queue run
 *  (`POST /fit/job`, the same numbers as `/fit`). `onProgress` gets the polled
 *  iteration fraction (an estimate: the server holds it below 1 until the fit
 *  returns). `signal` cancels the SERVER's solve, not just the wait, and the
 *  call then rejects with an AbortError: an answer that raced the cancel is
 *  discarded here, never returned. */
export async function reflFit(
  body: ReflFitRequest,
  signal?: AbortSignal,
  onProgress?: (fraction: number, message: string, status?: "pending" | "running" | "done" | "error" | "cancelled") => void,
): Promise<ReflFitResult> {
  const aborted = (): DOMException => new DOMException("aborted", "AbortError");
  // The submit is not abortable on purpose: aborting it could orphan a job whose id we never saw.
  const { job_id } = await postJSON<{ job_id: string }>("/api/reflectivity/fit/job", body);
  const cancel = (): void => void cancelReflJob(job_id).catch(() => undefined);
  if (signal?.aborted) {
    cancel();
    throw aborted();
  }
  signal?.addEventListener("abort", cancel, { once: true });
  try {
    // Fits are often sub-second: poll quickly rather than at the DREAM cadence.
    const result = await pollReflJob<ReflFitResult>(job_id, onProgress, 250);
    if (signal?.aborted) throw aborted();
    return result;
  } catch (e) {
    if (e instanceof ReflJobCancelled) throw aborted();
    throw e;
  } finally {
    signal?.removeEventListener("abort", cancel);
  }
}

// ── the posterior of a fit: DREAM through the job queue (P2.2 slice 4) ─────

export type ReflDreamRequest = components["schemas"]["ReflDreamRequest"];

/** One sampled parameter (a tied one reports its target's posterior). */
export interface ReflPosteriorParam {
  name: string;
  tie: string | null;
  median: number;
  interval68: [number, number];
  interval95: [number, number];
  /** The best draw (MAP under the flat prior). */
  map: number | null;
  rhat: number | null;
  rhat_flag: boolean;
  /** The bounds, not the data, limit the 95% interval. */
  at_bound: boolean;
}

type Percentiles = Record<"lo95" | "lo68" | "median" | "hi68" | "hi95", (number | null)[]>;

/** `calc.refl_dream_check.misfit`: the run's best draw does not describe the data. */
export interface ReflMisfit {
  chi2: number;
  n_points: number;
  reduced_chi2: number;
  limit: number;
  /** Set when one channel is far off; the numbers above are then that channel's. */
  channel?: string;
  /** Set instead when the best draw fits but this share of the draws is far above it. */
  stray?: number;
  message: string;
}

/** The finished job's result: `calc.refl_dream.sample_reflectivity`'s dict
 *  (the route's OpenAPI response is untyped, so this mirrors it by hand). */
export interface ReflPosteriorResult {
  parameters: ReflPosteriorParam[];
  free: string[];
  correlation: (number | null)[][];
  map_chi2: number | null;
  n_points: number;
  /** Set when even the best draw is far from the data; `converged` only says the chains agree. */
  misfit?: ReflMisfit | null;
  convergence: {
    converged: boolean;
    rhat_threshold: number;
    rhat_max: number | null;
    flagged: string[];
    /** Parameters whose R-hat could not be computed (too few generations). */
    unmeasured: string[];
    stopped: "completed" | "deadline" | "cancelled";
    burn: number;
    burn_requested: number;
    thin: number;
    n_chains: number;
    n_generations: number;
    /** Generations kept after burn-in (thinned). */
    n_kept_generations: number;
    n_generations_requested: number;
    n_draws: number;
    n_band_draws: number;
    n_evaluations: number;
    seed: number | null;
    reproducible: boolean;
  };
  /** R(Q) percentiles per channel, on the fitted points. */
  r_bands: ({ label: string; spin: "+" | "-" | "+-" | "-+" | null; q: number[]; r: number[]; dr: number[] | null } & Percentiles)[];
  /** SLD(z) percentiles per spin state (and per stack of a mixture), on one z grid. */
  sld_bands: ({ spin: "+" | "-" | "+-" | "-+" | null; stack?: string; set?: string | null; z: number[] } & Percentiles)[];
  /** Tilted or spin-flip models: the credible bands of the nuclear SLD, the magnetic SLD and the angle, per sample and
   *  (for a mixture) stack ("stack 1" / "stack 2"). The angle is null at depths where no draw has a magnetic layer. */
  magnetic_bands?: ({ set?: string | null; stack?: string; z: number[] } & Record<"nuclear" | "magnetic" | "angle", Percentiles>)[];
  warnings: string[];
}

/** Queue a DREAM run; poll the returned job id with `pollReflJob`. A request
 *  the sampler would refuse is rejected here, before anything is queued. */
export function reflDream(
  body: ReflDreamRequest,
): Promise<{
  job_id: string;
  plan: { n_free: number; n_chains: number; n_generations: number; n_evaluations: number; band_draws: number };
}> {
  return postJSON("/api/reflectivity/dream", body);
}

export type ReflDreamEstimate = components["schemas"]["ReflDreamEstimate"];

/** How long that run would take (the server's own sizes and measured time per evaluation), before it is queued. */
export function reflDreamEstimate(body: ReflDreamRequest, signal?: AbortSignal): Promise<ReflDreamEstimate> {
  return postJSON("/api/reflectivity/dream/estimate", body, signal);
}

// ── the job's poll loop ──────────────────────────────────────────────────────
//
// lib/jobs.ts's `pollJob`/`cancelJob`, RESTATED here rather than imported,
// deliberately: lib/jobs lives in the lazy Curve Fit chunk, and importing it
// from this lazy chunk too splits it into a shared chunk whose name the EAGER
// entry then lists in both workshops' preload maps — measured +34 B against an
// eager budget with 51 B of headroom (2026-09-24, vite build after npm ci).
// Same transport (GET-poll /api/jobs/{id}, then /result; error text through
// http.ts's shared `ensureOk`); reflectivityJobs.test.ts runs lib/jobs as the
// oracle over the same job histories, so the two cannot drift.

/** Thrown when the job ends as cancelled — deliberate, not an error. */
export class ReflJobCancelled extends Error {
  constructor(jobId: string) {
    super(`job ${jobId} cancelled`);
    this.name = "ReflJobCancelled";
  }
}

interface JobSnap {
  status: "pending" | "running" | "done" | "error" | "cancelled";
  progress: number;
  message: string;
  error?: string;
}

/** Poll a job to its terminal state: its result on `done`; throws
 *  Error(job error) on `error` and ReflJobCancelled on `cancelled`.
 *  `onProgress` fires on every poll. */
export async function pollReflJob<T>(
  id: string,
  onProgress?: (fraction: number, message: string, status?: JobSnap["status"]) => void,
  intervalMs = 1000,
): Promise<T> {
  for (;;) {
    const snap = await getJSON<JobSnap>(`/api/jobs/${id}`);
    onProgress?.(snap.progress, snap.message, snap.status);
    if (snap.status === "done") return (await getJSON<{ result: T }>(`/api/jobs/${id}/result`)).result;
    if (snap.status === "error") throw new Error(snap.error || "job failed");
    if (snap.status === "cancelled") throw new ReflJobCancelled(id);
    await new Promise((resolve) => setTimeout(resolve, intervalMs));
  }
}

/** Request cooperative cancellation; the poll loop then settles as cancelled. */
export function cancelReflJob(id: string): Promise<unknown> {
  return postJSON(`/api/jobs/${id}/cancel`, {});
}
