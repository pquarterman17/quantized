// One Baseline estimate over its input rows (split out of useBaseline.ts): the whole worksheet, or
// the chosen range's rows. The result is full length and blank (null) outside the range, so the
// overlay and the subtracted column line up by SOURCE row (lib/rangeColumnWrite).

import { analysisDataFingerprint } from "../../../lib/analysisResultFreshness";
import { fitRangeRecord } from "../../../lib/analysisRangeRule";
import type { Dataset } from "../../../lib/types";
import { baselineBy, callBaselinePreview, type BaselinePreview } from "./baselineCall";
import { baselineInput, type BaselineBinding } from "./baselineInput";
import { currentBaselineSubset, expandToRows } from "./useBaselineRange";
import type { BaselineMethod, BaselineParams } from "./useBaseline";

/** One estimate, with exactly what it was computed on (the shell keys it). */
export interface Estimate extends BaselinePreview {
  binding: BaselineBinding;
  /** The source's analysis-view fingerprint: the shared commit refuses a source that changed since. */
  fp: string;
  /** The source rows a chosen range kept (the baseline is blank on every other row). */
  rows?: number[];
  /** The range the estimate was made over, as a saved result records it. */
  fitRange?: ReturnType<typeof fitRangeRecord>;
}

export async function estimateBaseline(
  ds: Dataset, plot: { xKey: number | null; yKeys: number[] | null; seriesOrder: number[] | null },
  method: BaselineMethod, params: BaselineParams, anchors: [number, number][],
): Promise<Estimate> {
  const subset = currentBaselineSubset(ds.id); // read now, after the async load, never a captured one
  const input = baselineInput(ds, plot.xKey, plot.yKeys, plot.seriesOrder, subset);
  if (typeof input === "string") throw new Error(input);
  const res = await callBaselinePreview(method, input.x, input.y, params, anchors, baselineBy(ds.data, input.binding.xKey, input.binding.yKey, input.rows));
  const n = ds.data.time.length;
  return {
    baseline: expandToRows(res.baseline, input.rows, n),
    ...(res.full ? { full: async () => expandToRows(await res.full!(), input.rows, n) } : {}),
    ...(res.warnings ? { warnings: res.warnings } : {}),
    binding: input.binding, fp: analysisDataFingerprint(ds),
    ...(input.rows ? { rows: input.rows, fitRange: fitRangeRecord(subset) } : {}),
  };
}
