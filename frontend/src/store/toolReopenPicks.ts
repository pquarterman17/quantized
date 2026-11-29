// The column picks a Reductions FFT tool, the Kaplan-Meier curve or the row-wise t-tests ran on (OPEN_ITEMS row 12). Those tools
// pick columns by position, so reopening one must prove each recorded column is
// still where it was before any setting is restored. Fail closed: a missing or
// moved pick (or a record that does not read back completely) opens the tool
// WITHOUT the settings, with a notice, and Replace is off. Lazy (opener only).

import type { ReopenPlan, ReopenSeed } from "../lib/committedOutputReopen";
import { frequencyCountSeed } from "../lib/frequencyCountReopenSeed";
import { kaplanMeierSeed } from "../lib/kaplanMeierReopenSeed";
import { spectrogramSeed } from "../lib/spectrogramReopenSeed";
import { rowTSeed } from "../lib/rowTReopenSeed";
import { pawleySeed } from "../lib/pawleyReopenSeed";
import { fftThicknessSeed, recordedPickProblem, reflectivityFftSeed } from "../lib/reductionsReopenSeed";
import { withTextGroupData } from "../lib/groupableColumns";
import { textChannelByName } from "../lib/textPickResult";
import type { Dataset } from "../lib/types";

type OkPlan = Extract<ReopenPlan, { ok: true }>;

const READERS: Readonly<Record<string, (seed: ReopenSeed) => unknown>> = {
  "fft-thickness": fftThicknessSeed,
  "reflectivity-fft": reflectivityFftSeed,
  "km-curve": kaplanMeierSeed,
  "row-t-tests": rowTSeed,
  "pawley": pawleySeed,
  "frequency-count": frequencyCountSeed,
  "signal-spectrogram": spectrogramSeed,
};

/** The Baseline binding a batch output ran on, by position AND name; null when it still holds. */
function baselineBindingProblem(plan: OkPlan, source: Dataset): string | null {
  const binding = plan.seed?.["binding"];
  const b = binding && typeof binding === "object" && !Array.isArray(binding) ? binding : null;
  const params = plan.seed?.["params"];
  if (typeof plan.seed?.["method"] !== "string" || !params || typeof params !== "object" || Array.isArray(params)) {
    return "Its method and settings were not recorded completely, so they are not restored.";
  }
  if (!b || typeof b["yKey"] !== "number" || typeof b["yLabel"] !== "string"
    || (b["xKey"] !== null && typeof b["xKey"] !== "number") || (b["xKey"] !== null && typeof b["xLabel"] !== "string")) {
    return "The channels it ran on were not recorded completely, so its settings are not restored.";
  }
  const labels = source.data.labels;
  const yOk = labels[b["yKey"]] === b["yLabel"];
  const xOk = b["xKey"] === null || labels[b["xKey"] as number] === b["xLabel"];
  return yOk && xOk ? null : `The recorded channel “${b["yLabel"]}” is no longer at its place in “${source.name}” (its columns changed), so its settings are not restored.`;
}

/** The Kaplan-Meier grouping column when it is a text column that only MOVED: the plan with its recorded picks and
 *  selection re-pointed at the column of the recorded NAME (exact, else a unique case-insensitive match).
 *  Null when no text pick moved, or none can be found (the position check below then names it and declines).
 *  Real channels are never re-pointed. */
function movedKmPlan(plan: OkPlan, source: Dataset): OkPlan | null {
  const seed = plan.seed;
  const sel = seed?.["selection"];
  const picks = plan.extra?.["picks"];
  if (plan.tool !== "km-curve" || !seed || !sel || typeof sel !== "object" || Array.isArray(sel) || !Array.isArray(picks)) return null;
  const by = sel["byCol"];
  const width = source.data.labels.length;
  const labels = withTextGroupData(source.data).labels;
  const at = picks.findIndex((p) => !!p && typeof p === "object" && !Array.isArray(p) && p["index"] === by);
  const pick = at >= 0 ? picks[at] : null;
  const label = pick && typeof pick === "object" && !Array.isArray(pick) ? pick["label"] : null;
  if (seed["survivalGroups"] !== true || typeof by !== "number" || by < width || typeof label !== "string" || labels[by] === label) return null;
  const now = textChannelByName(labels, width, label);
  if (now === null) return null;
  const moved = picks.map((p, i) => (i === at ? { index: now, label: labels[now] } : p));
  return { ...plan, seed: { ...seed, selection: { ...sel, byCol: now } }, extra: { ...plan.extra, picks: moved } };
}

/** The plan, with its seed dropped (and why) when the recorded column pick or settings cannot be trusted. */
export function guardRecordedPicks(plan: OkPlan, source: Dataset | undefined): OkPlan {
  // The grouping text column moved: found again by its name, then every pick is still checked below.
  plan = (source && !source.pending ? movedKmPlan(plan, source) : null) ?? plan;
  const batchBaseline = plan.tool === "baseline-subtract" && plan.resultProducer === "baseline-batch";
  const reader = READERS[plan.tool];
  if ((!reader && !batchBaseline) || !plan.seed || !source) return plan;
  const problem = source.pending
    ? `“${source.name}” is still loading, so its columns cannot be checked against the record. Load it, then reopen.`
    : batchBaseline ? baselineBindingProblem(plan, source)
    : recordedPickProblem(withTextGroupData(source.data).labels, plan.extra, source.name, String(source.data.metadata?.["x_column_name"] ?? "x"));
  const unreadable = reader ? reader(plan.seed) === null : false;
  if (!problem && !unreadable) return plan;
  const reason = problem ?? "Its recorded settings are incomplete, so they are not restored.";
  return {
    ...plan, seed: null, extra: null,
    // A plan notice that says the settings ARE restored would contradict this one: show only this one then.
    notice: [plan.notice?.includes("settings are restored") ? null : plan.notice, `${plan.toolLabel} opens without this result's settings. ${reason}`].filter(Boolean).join(" "),
    replaceBlocked: reason,
  };
}
