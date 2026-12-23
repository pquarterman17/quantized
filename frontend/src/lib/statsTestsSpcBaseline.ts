// Statistical-tests workshop — X-bar Phase I / Phase II settings (gap audit 3.2 item 2).
//
// "rows": the user picks the baseline SUBGROUPS (Phase I); the limits are computed there and the
// result carries them as a frozen `limit_set` (method, estimator, centre, sigma-hat, constants, source,
// revision). "frozen": that stored set is applied unchanged to the points in the data (Phase II), nothing
// is recomputed. The frozen set lives in the saved result's settings (`params.spc.baseline`), so reopening
// keeps it; a result with a baseline is a gated field (workspaceValueGates.ts RESULT_SPC_BASELINE).
// Pure: no store, no React.

import type { FrozenLimitSet } from "./api/statsTestsSpc";
import { appliedLines, appliedSet, measurementText, sameMeasurement, type SpcApplied, type SpcMeasurement } from "./spcFrozenMatch";

export type SpcBaselineMode = "off" | "rows" | "frozen";

export type SpcBaseline = {
  mode: SpcBaselineMode;
  /** 1-based, inclusive subgroup positions of the Phase I rows (mode "rows"). */
  from: number;
  to: number;
  frozen: FrozenLimitSet | null;
  /** The measurement the user said the frozen limits belong to, when the set alone does not say so. */
  applied?: SpcApplied;
};

export const DEFAULT_SPC_BASELINE: SpcBaseline = { mode: "off", from: 1, to: 20, frozen: null };

export const SPC_BASELINE_MODES: readonly { id: SpcBaselineMode; label: string }[] = [
  { id: "off", label: "No baseline (limits from all subgroups)" },
  { id: "rows", label: "Phase I: compute limits on baseline subgroups" },
  { id: "frozen", label: "Phase II: apply the frozen limits" },
];

export const FROZEN_VERSION = 2;

const isObj = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);
const fin = (v: unknown): v is number => typeof v === "number" && Number.isFinite(v);

const numbers = (v: Record<string, unknown>): boolean => fin(v.center) && fin(v.sigma_hat) && (v.dispersion_mean === null || fin(v.dispersion_mean));
const named = (v: unknown): v is Record<string, unknown> => isObj(v) && typeof v.name === "string" && typeof v.unit === "string";

/** Version 2 names its measurement. Releases up to 0.59.0 read version 1 only: they show such a result but do not rerun
 *  it, so they cannot apply the limits to another measurement unasked. */
const knownVersion = (f: Record<string, unknown>): boolean =>
  (f.version === 1 && f.measured === undefined) || (f.version === FROZEN_VERSION && named(f.measured));

/** Restore from a saved record: absent -> default; present but invalid -> null. */
export function restoreSpcBaseline(raw: unknown): SpcBaseline | null {
  if (raw === undefined) return DEFAULT_SPC_BASELINE;
  if (!isObj(raw) || !["off", "rows", "frozen"].includes(String(raw.mode)) || !fin(raw.from) || !fin(raw.to)) return null;
  const f = raw.frozen;
  if (f !== null && !(isObj(f) && knownVersion(f) && isObj(f.source) && fin(f.center) && fin(f.sigma_hat) && (f.chart === "xbar-r" || f.chart === "xbar-s"))) return null;
  const said = raw.applied;
  if (said !== undefined && !(named(said) && (said.sheet === undefined || typeof said.sheet === "string") && (said.converted === undefined || (isObj(said.converted) && numbers(said.converted))))) return null;
  return { mode: raw.mode as SpcBaselineMode, from: raw.from, to: raw.to, frozen: f as FrozenLimitSet | null, ...(said !== undefined ? { applied: said as SpcApplied } : {}) };
}

/** The request fields for an X-bar chart of the measurement `now`, or the refusal in plain words. */
export function baselineRequest(b: SpcBaseline, chart: string, now: SpcMeasurement): { fields: Record<string, unknown> } | { error: string } {
  if (b.mode === "off") return { fields: {} };
  if (chart !== "xbar-r" && chart !== "xbar-s") return { fields: {} };
  if (b.mode === "frozen") {
    if (!b.frozen) return { error: "No frozen limits yet: run a Phase I baseline, then use Freeze limits." };
    if (b.frozen.chart !== chart) return { error: `The frozen limits are for the ${b.frozen.chart} chart; pick that chart or freeze again.` };
    const set = appliedSet(b.frozen, b.applied, now);
    return "error" in set ? set : { fields: { frozen_limits: set } };
  }
  if (!Number.isInteger(b.from) || !Number.isInteger(b.to) || b.from < 1 || b.to - b.from < 1) {
    return { error: "The baseline needs whole subgroup positions 'from' and 'to' (at least two subgroups)." };
  }
  // A new baseline of the same measurement is the next revision of its limits; another measurement starts its own.
  const before = b.frozen && (!b.frozen.measured || sameMeasurement(b.frozen.measured, now)) ? b.frozen.revision : 0;
  return { fields: { baseline: [b.from - 1, b.to], limit_revision: before + 1 } };
}

/** What the worksheet knows about a baseline, and the calculation does not. */
export interface FreezeSource {
  id: string;
  name: string;
  measured: SpcMeasurement;
  /** The data's fingerprint when the limits were frozen. */
  revision: string;
  grouping: string;
  /** The row range of the run ("rows 5-40"), or "" for the whole worksheet. */
  rows: string;
}

/** The frozen set with where it came from. A statement about an earlier set does not carry over. */
export function freezeLimits(b: SpcBaseline, set: FrozenLimitSet, from: FreezeSource): SpcBaseline {
  const base = set.baseline;
  const scope = base ? `subgroups ${base.start + 1}-${base.stop}` : "all subgroups";
  const source = {
    ...set.source, dataset_id: from.id, dataset_name: from.name, row_scope: scope, revision: from.revision, grouping: from.grouping,
    ...(from.rows ? { rows: from.rows } : {}),
  };
  const measured = { name: from.measured.name, unit: from.measured.unit };
  return { mode: "frozen", from: b.from, to: b.to, frozen: { ...set, version: FROZEN_VERSION, measured, source } };
}

/** Result-settings lines (label, value) for a chart with a baseline. */
export function baselineSettings(b: SpcBaseline): [string, string][] {
  if (b.mode === "rows") return [["Baseline (Phase I)", `subgroups ${b.from}-${b.to}; limits computed there and frozen`]];
  if (b.mode === "frozen" && b.frozen) {
    const s = b.frozen.source;
    return [["Baseline (Phase II)", `frozen limits r${b.frozen.revision}: center ${b.frozen.center}, sigma-hat ${b.frozen.sigma_hat}, from ${s.dataset_name ?? "?"} (${s.row_scope ?? "?"})`],
      ["Limits frozen for", appliedLines(b.frozen)[0][1]],
      ...(b.applied ? [["Limits confirmed for", `${measurementText(b.applied)}${b.applied.converted ? ", converted" : ""}`] as [string, string]] : [])];
  }
  return [];
}
