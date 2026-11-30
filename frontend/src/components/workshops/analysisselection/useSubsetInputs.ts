import { ROW_POLICY, type AnalysisInputs } from "../../../lib/analysisInputs";
import type { SubsetRule } from "../../../lib/analysisSubset";
import { useAnalysisInputs } from "./useAnalysisInputs";
import { useToolAnalysisSelection } from "./useToolAnalysisSelection";

type InputOptions = Omit<Parameters<typeof useAnalysisInputs>[0], "policy" | "subset" | "selection" | "followActive">;

/** The inputs of a statistics tool that carries its own subset range (rows only, no X role): seeds and keeps the
 *  tool's own selection slot, then resolves the analysis view over its row range and selected rows, refused by
 *  `rule` when the range leaves too few rows (lib/analysisSubset). A tool with a categorical or
 *  grouping X passes `noX: false` so its line still names it. */
export function useSubsetInputs(toolId: string, rule: SubsetRule, options: InputOptions): AnalysisInputs {
  useToolAnalysisSelection(toolId);
  return useAnalysisInputs({ noX: true, ...options, policy: ROW_POLICY.analysisSubset, subset: { toolId, ...rule } });
}
