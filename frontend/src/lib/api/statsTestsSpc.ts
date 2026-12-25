// Statistical-tests workshop wrappers, part four (GAP_AUDIT_9 J14): SPC control
// charts and process capability. Request shapes come from the generated OpenAPI
// schema; the routes return plain calc dicts (non-finite values arrive as null).

import { postJSON } from "./http";
import type { components } from "./schema";

type S = components["schemas"];
type Num = number | null;

export type SpcChartKind = "xbar-r" | "xbar-s" | "imr" | "p" | "np" | "c" | "u" | "ewma" | "cusum";

export interface SpcViolation { rule: string; label: string; indices: number[] }

/** A dispersion point of a singleton subgroup (and its limits) has no value: it arrives as null. */
export type SpcNum = number | null;

export interface SpcPanel {
  name: string;
  values: SpcNum[];
  center: number;
  /** Per-point centre, only when it changes along the chart (the R / S panel of an unequal-size chart). */
  center_line?: SpcNum[];
  ucl: SpcNum[];
  lcl: SpcNum[];
  beyond_limits: number[];
  violations: SpcViolation[];
  flagged: number[];
}

/** A frozen X-bar limit set (calc.spc_varying): computed on a Phase I baseline, applied unchanged to later points. */
// A type alias (not an interface) so it stays assignable to a saved result's JSON `parameters`.
export type FrozenLimitSet = {
  version: number;
  revision: number;
  chart: "xbar-r" | "xbar-s";
  center: number;
  sigma_hat: number;
  dispersion_mean: number | null;
  estimator: string;
  limits: string;
  constants: string;
  baseline: { start: number; stop: number; n_subgroups: number; subgroup_sizes: number[] } | null;
  /** Where it came from (filled when the limits are frozen): dataset_id, dataset_name, row_scope, and from version 2 the
   *  data's fingerprint (`revision`), the subgroup definition (`grouping`) and the row range (`rows`), when there is one. */
  source: { [k: string]: string };
  /** Version 2: the measured column. Absent in sets frozen before it was recorded. */
  measured?: { name: string; unit: string };
  /** Only in a request and its answer: what the set was applied to and how that was decided (lib/spcFrozenMatch). */
  applied_to?: { name: string; unit: string; how: "same" | "confirmed" | "converted"; frozen_center?: number; frozen_sigma_hat?: number };
};

export type SpcLimitsMode = "computed" | "baseline" | "frozen";

export interface ControlChartResult {
  chart: SpcChartKind;
  n_subgroups: number;
  subgroup_size: Num;
  panels: SpcPanel[];
  sigma_within: Num;
  grand_mean: number;
  dispersion_mean: Num;
  constants: Record<string, number> | null;
  out_of_control: number;
  /** The data have no spread, so the limits have no width; absent otherwise. */
  warnings?: string[];
  /** X-bar charts with unequal sizes or a baseline (calc.spc_varying); absent for equal-size data. */
  subgroup_sizes?: number[];
  /** Input position of each plotted subgroup (differs from 0..k-1 when an empty subgroup was dropped). */
  subgroup_index?: number[];
  constants_by_n?: Record<string, Record<string, number>>;
  limits_mode?: SpcLimitsMode;
  /** "before" | "I" | "II" per point, or null when no baseline is used. */
  phases?: string[] | null;
  limit_set?: FrozenLimitSet;
  singleton_subgroups?: number[];
  missing_observations?: number;
  /** EWMA / CUSUM only: the parameters used and where target / sigma came from. */
  params?: Record<string, number | string>;
  /** CUSUM only: the first signal per side and the estimated shift start (0-based). */
  signals?: { side: "upper" | "lower"; first_signal: number; estimated_shift_start: number }[];
}

export interface CapabilityIndices {
  sigma: number;
  cp?: Num; cpk?: Num; cpu?: Num; cpl?: Num;
  pp?: Num; ppk?: Num; ppu?: Num; ppl?: Num;
  ci: Record<string, [number, number] | null>;
}

export interface PpmSplit { below: Num; above: Num; total: number }

export interface CapabilityResult {
  n: number; mean: number; lsl: Num; usl: Num; target: Num; alpha: number;
  within: CapabilityIndices; overall: CapabilityIndices; cpm: Num;
  within_method: string; ppm_within: PpmSplit; ppm_overall: PpmSplit;
  histogram: { edges: number[]; counts: number[] };
  normality_p: Num; ci_note: string;
}

export const statsControlChart = (body: S["ControlChartRequest"], signal?: AbortSignal): Promise<ControlChartResult> =>
  postJSON("/api/stats/control-chart", body, signal);
export const statsCapability = (body: S["CapabilityRequest"], signal?: AbortSignal): Promise<CapabilityResult> =>
  postJSON("/api/stats/capability", body, signal);
