// "Open in Map analysis" (lane polygon-replay): the checks before a recorded
// peaks / ROI-volume result restores its settings, and the hand-off of its
// recorded polygon to the map as the WORKING polygon. Fail closed: the map in
// front of the tool must be the same map grid on the same channels as the one
// the result ran on; otherwise the tool opens WITHOUT the settings (and the
// polygon is not drawn), with the reason, and Replace is off. Lazy (opener only).

import type { ReopenPlan } from "../lib/committedOutputReopen";
import { mapAnalysisSeed, mapReopenProblem } from "../lib/mapAnalysisReopenSeed";
import type { Dataset } from "../lib/types";
import { useApp } from "./useApp";

type OkPlan = Extract<ReopenPlan, { ok: true }>;

/** The plan, with its seed dropped (and why) when the recorded map or settings cannot be trusted for `source`. */
export function guardRecordedMap(plan: OkPlan, source: Dataset | undefined): OkPlan {
  if (plan.tool !== "map-analysis" || !plan.seed || !source) return plan;
  const seed = mapAnalysisSeed(plan.seed, plan.extra);
  const problem = source.pending
    ? `“${source.name}” is still loading, so its grid cannot be checked against the record. Load it, then reopen.`
    : !seed ? "Its recorded settings are incomplete, so they are not restored."
    : mapReopenProblem(seed, source.data, source.name);
  if (!problem) return plan;
  return {
    ...plan, seed: null, extra: null,
    notice: [plan.notice?.includes("settings are restored") ? null : plan.notice, `${plan.toolLabel} opens without this result's settings. ${problem}`].filter(Boolean).join(" "),
    replaceBlocked: problem,
  };
}

/** Make the recorded polygon the working polygon (a plan that passed the guard only). It is a working shape: outside undo and the `.dwk`. */
export function restoreRecordedPolygon(plan: OkPlan): boolean {
  const polygon = plan.tool === "map-analysis" && plan.seed ? mapAnalysisSeed(plan.seed, plan.extra)?.polygon ?? null : null;
  if (!polygon) return false;
  useApp.getState().setMapPolygon({ ...polygon, points: polygon.points.map(([x, y]) => [x, y]) });
  return true;
}
