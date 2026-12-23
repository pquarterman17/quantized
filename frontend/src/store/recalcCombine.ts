// "Recalculate" for a Combine scans output: the joined worksheet is a committed
// output with its recipe recorded (`parameters.settings.params`, the same object
// the pipeline replays), so when a source scan changes (a row excluded, a
// re-import, a correction) the recalc pass re-runs the recipe and writes the new
// joined curve INTO the same worksheet (the commit's Replace path), keeping its
// id, name and place. Other committed outputs have no recipe to replay and stay
// stale until their tool runs again (lib/committedOutputGraph.ts). Lazy.

import { combineParamsOf } from "../lib/transformCombine";
import type { AnalysisResult } from "../lib/analysisResult";
import { commitTransformOutput } from "./commitTransformOutput";
import { useToolReopen } from "./toolReopen";
import type { AppState } from "./useApp";

export const COMBINE_PRODUCER = "transform-combine";

/** The Combine scans results whose output worksheet is stale. */
export const staleCombineResults = (results: readonly AnalysisResult[], stale: readonly string[]): AnalysisResult[] =>
  results.filter((r) => r.producer.id === COMBINE_PRODUCER && r.outputs.some((o) => stale.includes(o.datasetId)));

/** Re-run the recorded recipe and replace the output in place. Throws the reason it could not. */
export async function recalcCombineOutput(get: () => AppState, result: AnalysisResult): Promise<void> {
  const raw = (result.parameters?.["settings"] as { params?: Record<string, unknown> } | undefined)?.params;
  if (!raw) throw new Error("its recipe is not recorded");
  const params = combineParamsOf(raw);
  const primary = result.sources[0]?.datasetId;
  const out = result.outputs[0]?.datasetId;
  if (!primary || !out) throw new Error("its source or output worksheet is missing");
  const ids = [primary, ...params.with.map((r) => r.id)];
  const gone = ids.find((id) => !get().datasets.some((d) => d.id === id));
  if (gone) throw new Error("a source worksheet is no longer in this workspace");
  // The commit replaces the result a session of its producer points at.
  const tool = COMBINE_PRODUCER;
  useToolReopen.getState().start(tool, {
    resultId: result.id, resultName: result.name, sourceId: primary, sourceIds: ids, outputId: out,
    outputName: get().datasets.find((d) => d.id === out)?.name ?? null, seed: null, extra: null, notice: null, replaceBlocked: null,
  });
  try {
    await commitTransformOutput(get, params, primary);
  } finally {
    useToolReopen.getState().end(tool);
  }
}
