// "Do I need this layer?": the layer check and the ranking of saved fits (routes/reflectivity_layercheck.py). Both are queued jobs,
// polled like a fit. The answers are the server's: the verdict's sentence is shown as it comes.

import type { ReflFitRequest } from "./reflectivity";
import { cancelReflJob, pollReflJob, ReflJobCancelled } from "./reflectivity";
import { getJSON, postJSON } from "./http";

/** What to ask about: a layer (1-based, as the fit's L1, L2 ...), its dead layers, its gradient, the second domain. */
export interface LayerCheckPart {
  kind: "layer" | "dead_layers" | "gradient" | "domain" | "own_value" | "zero";
  layer?: number;
  name?: string;
}

export type CheckState = "supported" | "better_without" | "cannot_tell";

export interface CheckFitParam {
  name: string;
  value: number;
  stderr?: number | null;
  vary: boolean;
}

export interface LayerCheckResult {
  part: LayerCheckPart & { what: string; removed: string[]; values_removed: number };
  table: { label: string; with: number | null; without: number | null }[];
  verdict: { state: CheckState; strength: string | null; message: string; kind: "quick" | "thorough"; if_limits_doubled?: string; hint?: string; statistic?: number };
  /** `judge` false: the fit is too poor to say anything (reduced chi-squared outside `judge_range`, the server's own limit). */
  error_scale: { judge: boolean; reduced: number | null; judge_range?: [number, number]; note?: string };
  changed: { name: string; now: string; with: number; without: number; units: number | null }[];
  warnings: string[];
  seconds: number;
  fits: { with: { parameters: CheckFitParam[]; reduced_chi2?: number | null }; without: { parameters: CheckFitParam[] } };
}

export interface RankRow {
  name: string;
  objective: number;
  n_free: number;
  n_points: number;
  reduced: number;
  statistic: number;
  behind_best: number;
  state: "best" | "indistinguishable" | "worse" | "cannot_tell";
  strength: string | null;
  weight: number;
  converged: boolean;
}

export interface RankResult {
  kind: "quick" | "thorough";
  ranking: RankRow[];
  warnings: string[];
  seconds: number;
}

export interface RankFit {
  name: string;
  parameters: ReflFitRequest["parameters"];
  channels: ReflFitRequest["channels"];
  graded?: ReflFitRequest["graded"];
  repeats?: ReflFitRequest["repeats"];
}

type Progress = (fraction: number, message: string, status?: "pending" | "running" | "done" | "error" | "cancelled") => void;

async function runJob<T>(url: string, body: unknown, signal: AbortSignal | undefined, onProgress: Progress | undefined): Promise<T> {
  const aborted = (): DOMException => new DOMException("aborted", "AbortError");
  const { job_id } = await postJSON<{ job_id: string }>(url, body);
  const cancel = (): void => void cancelReflJob(job_id).catch(() => undefined);
  if (signal?.aborted) {
    cancel();
    throw aborted();
  }
  signal?.addEventListener("abort", cancel, { once: true });
  try {
    const result = await pollReflJob<T>(job_id, onProgress, 250);
    if (signal?.aborted) throw aborted();
    return result;
  } catch (e) {
    if (e instanceof ReflJobCancelled) throw aborted();
    throw e;
  } finally {
    signal?.removeEventListener("abort", cancel);
  }
}

/** Refit without the part and compare. `thorough` also computes the evidence (10 to 30 s). */
export function layerCheck(body: ReflFitRequest, part: LayerCheckPart, thorough: boolean, signal?: AbortSignal, onProgress?: Progress): Promise<LayerCheckResult> {
  return runJob<LayerCheckResult>("/api/reflectivity/layercheck/job", { ...body, part, thorough }, signal, onProgress);
}

/** Rank saved fits of the same data. A fit of other data, Q range or weighting is refused with the reason (a thrown error). */
export function layerRank(fits: RankFit[], weighting: "dr" | "log", thorough: boolean, signal?: AbortSignal, onProgress?: Progress): Promise<RankResult> {
  return runJob<RankResult>("/api/reflectivity/layercheck/rank/job", { fits, weighting, thorough }, signal, onProgress);
}

let judge: Promise<[number, number]> | null = null;
/** The reduced chi-squared range the server can judge in (asked once). */
export function judgeRange(): Promise<[number, number]> {
  judge ??= getJSON<{ judge_range: [number, number] }>("/api/reflectivity/layercheck/limits").then((r) => r.judge_range).catch(() => {
    judge = null;
    return [0, Infinity] as [number, number];
  });
  return judge;
}
