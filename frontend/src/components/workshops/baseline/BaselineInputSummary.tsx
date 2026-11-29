// Baseline's line of the shared input contract (lib/analysisInputs): the
// plotted channel against its own X, over the analysis view: excluded and
// filtered-out rows are always left out (owner decision 2026-11-29). The estimate
// reads its rows through the same resolver call (`baselineInput`).
//
// Once a baseline range is chosen (the range section above: X values or rows, owner
// decision 2026-11-29) the estimate reads only that subset (the analysis view: excluded
// and filtered-out rows stay out) and the line says so. The baseline it draws and
// subtracts is full length and BLANK outside the range (lib/rangeColumnWrite), so the
// overlay and "Subtract" still line up row for row. The range is Baseline's own: a range
// set in another tool is never read here.

import { ROW_POLICY } from "../../../lib/analysisInputs";
import { toolSelectionOf, useAnalysisSelection } from "../../../store/analysisSelection";
import { hasBaselineSubset } from "./baselineInput";
import AnalysisInputSummary from "../analysisselection/AnalysisInputSummary";
import { useAnalysisInputs } from "../analysisselection/useAnalysisInputs";
import type { BaselineBinding } from "./useBaseline";

export default function BaselineInputSummary({ binding }: { binding: BaselineBinding | null }) {
  const item = useAnalysisSelection((s) => toolSelectionOf(s, "baseline")?.items.find((entry) => entry.datasetId === binding?.datasetId) ?? null);
  const inputs = useAnalysisInputs({
    xKey: binding?.xKey ?? null, yKeys: binding ? [binding.yKey] : [], selection: item,
    policy: hasBaselineSubset(item) ? ROW_POLICY.selection : ROW_POLICY.analysisView,
  });
  return binding ? <AnalysisInputSummary inputs={inputs} /> : null;
}
