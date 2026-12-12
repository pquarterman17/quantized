// Statistical-tests workshop — X-bar Phase I / Phase II settings (gap audit 3.2 item 2).
//
// "rows": the user picks the baseline SUBGROUPS (Phase I); the limits are computed there and the
// result carries them as a frozen `limit_set` (method, estimator, centre, sigma-hat, constants, source,
// revision). "frozen": that stored set is applied unchanged to the points in the data (Phase II), nothing
// is recomputed. The frozen set lives in the saved result's settings (`params.spc.baseline`), so reopening
// keeps it; a result with a baseline is a gated field (workspaceValueGates.ts RESULT_SPC_BASELINE).
// Pure: no store, no React.

import type { FrozenLimitSet } from "./api/statsTestsSpc";

export type SpcBaselineMode = "off" | "rows" | "frozen";

export type SpcBaseline = {
  mode: SpcBaselineMode;
  /** 1-based, inclusive subgroup positions of the Phase I rows (mode "rows"). */
  from: number;
  to: number;
  frozen: FrozenLimitSet | null;
};

export const DEFAULT_SPC_BASELINE: SpcBaseline = { mode: "off", from: 1, to: 20, frozen: null };

export const SPC_BASELINE_MODES: readonly { id: SpcBaselineMode; label: string }[] = [
  { id: "off", label: "No baseline (limits from all subgroups)" },
  { id: "rows", label: "Phase I: compute limits on baseline subgroups" },
  { id: "frozen", label: "Phase II: apply the frozen limits" },
];

const isObj = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);
const fin = (v: unknown): v is number => typeof v === "number" && Number.isFinite(v);

/** Restore from a saved record: absent -> default; present but invalid -> null. */
export function restoreSpcBaseline(raw: unknown): SpcBaseline | null {
  if (raw === undefined) return DEFAULT_SPC_BASELINE;
  if (!isObj(raw) || !["off", "rows", "frozen"].includes(String(raw.mode)) || !fin(raw.from) || !fin(raw.to)) return null;
  const f = raw.frozen;
  if (f !== null && !(isObj(f) && f.version === 1 && fin(f.center) && fin(f.sigma_hat) && (f.chart === "xbar-r" || f.chart === "xbar-s"))) return null;
  return { mode: raw.mode as SpcBaselineMode, from: raw.from, to: raw.to, frozen: f as FrozenLimitSet | null };
}

/** The request fields for an X-bar chart, or the refusal in plain words. */
export function baselineRequest(b: SpcBaseline, chart: string): { fields: Record<string, unknown> } | { error: string } {
  if (b.mode === "off") return { fields: {} };
  if (chart !== "xbar-r" && chart !== "xbar-s") return { fields: {} };
  if (b.mode === "frozen") {
    if (!b.frozen) return { error: "No frozen limits yet: run a Phase I baseline, then use Freeze limits." };
    if (b.frozen.chart !== chart) return { error: `The frozen limits are for the ${b.frozen.chart} chart; pick that chart or freeze again.` };
    return { fields: { frozen_limits: b.frozen } };
  }
  if (!Number.isInteger(b.from) || !Number.isInteger(b.to) || b.from < 1 || b.to - b.from < 1) {
    return { error: "The baseline needs whole subgroup positions 'from' and 'to' (at least two subgroups)." };
  }
  return { fields: { baseline: [b.from - 1, b.to], limit_revision: (b.frozen?.revision ?? 0) + 1 } };
}

/** The frozen set with where it came from (the calc knows the chart and estimator, not the worksheet). */
export function freezeLimits(b: SpcBaseline, set: FrozenLimitSet, dataset: { id: string; name: string }): SpcBaseline {
  const base = set.baseline;
  const scope = base ? `subgroups ${base.start + 1}-${base.stop}` : "all subgroups";
  return { ...b, mode: "frozen", frozen: { ...set, source: { ...set.source, dataset_id: dataset.id, dataset_name: dataset.name, row_scope: scope } } };
}

/** Result-settings lines (label, value) for a chart with a baseline. */
export function baselineSettings(b: SpcBaseline): [string, string][] {
  if (b.mode === "rows") return [["Baseline (Phase I)", `subgroups ${b.from}-${b.to}; limits computed there and frozen`]];
  if (b.mode === "frozen" && b.frozen) {
    const s = b.frozen.source;
    return [["Baseline (Phase II)", `frozen limits r${b.frozen.revision}: center ${b.frozen.center}, sigma-hat ${b.frozen.sigma_hat}, from ${s.dataset_name ?? "?"} (${s.row_scope ?? "?"})`]];
  }
  return [];
}
