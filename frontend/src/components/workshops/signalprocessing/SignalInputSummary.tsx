// Signal Processing's line of the shared input contract (lib/analysisInputs):
// the active worksheet, its X/time axis, the picked signal columns and the row
// policy of the single run. By default that is the analysis view (excluded and
// filtered-out rows are left out, as in every other tool); the "Use
// excluded/filtered rows" option on switches to the full worksheet.

import { ROW_POLICY } from "../../../lib/analysisInputs";
import { Checkbox } from "../../primitives/Checkbox";
import AnalysisInputSummary from "../analysisselection/AnalysisInputSummary";
import { useAnalysisInputs } from "../analysisselection/useAnalysisInputs";

interface Props {
  channels: readonly number[];
  useAllRows: boolean;
  onUseAllRows: (value: boolean) => void;
  /** A subset range is set: it always reads the analysis view, so the option is off and cannot be changed. */
  rangeSet?: boolean;
}

export default function SignalInputSummary({ channels, useAllRows, onUseAllRows, rangeSet = false }: Props) {
  const inputs = useAnalysisInputs({
    xKey: null, yKeys: channels, policy: useAllRows ? ROW_POLICY.fullWorksheet : ROW_POLICY.analysisView,
  });
  return (
    <>
      <AnalysisInputSummary inputs={inputs} />
      <Checkbox checked={useAllRows} onChange={onUseAllRows} disabled={rangeSet} title={rangeSet ? "A subset range always reads the analysis view: excluded and filtered rows stay out. Clear the range to use them." : undefined}>Use excluded/filtered rows</Checkbox>
    </>
  );
}
