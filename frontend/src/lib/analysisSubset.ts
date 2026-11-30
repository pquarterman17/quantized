// The subset range of a statistics tool (decision 5 of docs/analysis_range_contract.md: no X role, so
// worksheet rows only). One predicate every entry point calls: the tool's live inputs, its Run, and a
// saved result's replay all pass the resolved inputs through `withSubsetRefusal`, so what the panel
// refuses is exactly what a run or a reopen refuses. Pure: no store, no React.
//
// The rows are the analysis view (exclusions and the Data Filter applied), then the tool's own row range
// and its offered "selected rows" (ROW_POLICY.analysisSubset). A range that leaves fewer finite rows than
// the analysis needs is refused with the reason, never widened to the whole data.

import { fitRangeRefusal, fitRangeShapeRefusal, tooFewPoints } from "./analysisRangeRule";
import type { AnalysisInputs, AnalysisInputsRefused, AnalysisInputsResolved } from "./analysisInputs";
import type { XFitRange } from "./analysisRangeRule";
import type { RowRange } from "./rowRange";

/** What a tool's own selection item contributes to its rows. */
export interface StatsSubset {
  /** An X window: only a tool with an X role (Time series) has one. */
  range?: XFitRange | null;
  rowRange?: RowRange | null;
  rowIds?: readonly number[] | null;
}

/** What the tool calls its range and the fewest rows its analysis reads. */
export interface SubsetRule {
  /** Lower case, as the sentence reads it: "distribution range". */
  noun: string;
  min: number;
}

/** A stable text for a result key: a result computed under one subset is not current under another. */
export function subsetKey(item: StatsSubset | null | undefined): string {
  const range = item?.rowRange && item.rowRange.was === undefined ? `${item.rowRange.from}-${item.rowRange.to}` : "";
  return `${range}|${item?.rowIds ? item.rowIds.join(",") : ""}`;
}

/** Rows (of the resolved subset) holding a finite value in at least one picked column. */
function pointsOf(inputs: AnalysisInputsResolved): number {
  const { data, yKeys } = inputs;
  let n = 0;
  for (let row = 0; row < data.time.length; row++) {
    if (yKeys.some((key) => Number.isFinite(key < 0 ? data.time[row] : data.values[row]?.[key]))) n++;
  }
  return n;
}

const refused = (inputs: AnalysisInputs, reason: string): AnalysisInputsRefused => ({
  ok: false, code: "no-rows", reason, dataset: inputs.dataset, policy: inputs.policy, datasetSource: inputs.datasetSource,
});

/** `inputs` as the subset allows it: unchanged, or a refusal saying why the range cannot be used. A tool with no
 *  range set keeps whatever refusal it always had. */
export function withSubsetRefusal(inputs: AnalysisInputs, item: StatsSubset | null | undefined, rule: SubsetRule): AnalysisInputs {
  const rowRange = item?.rowRange ?? null;
  const range = item?.range ?? null;
  if ((!rowRange && !range) || !inputs.dataset) return inputs;
  const shape = fitRangeShapeRefusal({ range, rowRange }, inputs.dataset.data.time.length, rule.noun);
  if (shape) return refused(inputs, shape);
  if (!inputs.ok) {
    // The resolver found nothing in the window: say it in the range's words.
    return inputs.code === "no-rows" && inputs.reason.startsWith("No rows remain") ? refused(inputs, tooFewPoints(0, rule.min, rule.noun, "points") ?? inputs.reason) : inputs;
  }
  const few = fitRangeRefusal({ range, rowRange }, inputs.dataset.data.time.length, { points: pointsOf(inputs), free: rule.min, need: "points" }, rule.noun);
  return few ? refused(inputs, few) : inputs;
}

/** The subset the RESOLVED inputs read, as a short key (a result keyed with it is not current under another subset). */
export function resolvedSubsetKey(inputs: AnalysisInputs): string {
  if (!inputs.ok || (!inputs.rowRange && !inputs.range && !inputs.rowsNarrowed)) return "";
  let hash = 0;
  for (const row of inputs.rowIds) hash = (Math.imul(hash, 31) + row + 1) | 0;
  return `${inputs.rowRange ? `${inputs.rowRange.from}-${inputs.rowRange.to}` : ""}${inputs.range ? `x${inputs.range.lo}-${inputs.range.hi}` : ""}:${inputs.rowCount}:${hash}`;
}
