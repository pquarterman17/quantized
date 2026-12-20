// The shared one-line input summary: what the tool analyses and the exact row
// policy (lib/analysisInputs). A refusal renders as the reason, never as a
// silently empty result. A row range the tool honours (set from the worksheet's
// "Use as row range") is stated in the line and can be cleared here, since a
// statistics tool has no row fields of its own.

import { analysisInputSummary, analysisRowPolicyNote, type AnalysisInputs } from "../../../lib/analysisInputs";
import { useAnalysisSelection, worksheetOwner, worksheetSelection } from "../../../store/analysisSelection";
import { Button } from "../../primitives";
import "./analysisInputReview.css";

/** `note` rewrites the row-policy sentence for a tool whose rows are used in two ways (a fit on some rows, applied to all). */
export default function AnalysisInputSummary({ inputs, note }: { inputs: AnalysisInputs; note?: (base: string) => string }) {
  const updateItem = useAnalysisSelection((state) => state.updateItem);
  // The range is narrowing this input, or emptied (a refusal): either way it can be cleared.
  const ranged = inputs.ok ? inputs.rowRange !== null : inputs.code === "no-rows" && inputs.dataset !== null;
  const datasetId = inputs.dataset?.id ?? null;
  // The WORKSHEET row range (never a range tool's own, which that tool's section clears): whichever window is focused.
  const held = useAnalysisSelection((state) =>
    datasetId !== null && !!worksheetSelection(state)?.items.some((item) => item.datasetId === datasetId && item.rowRange));
  return (
    <div className={`qzk-analysis-input-line${inputs.ok ? "" : " blocked"}`} aria-label="Analysis input" data-refusal={inputs.ok ? undefined : inputs.code}>
      <span>{analysisInputSummary(inputs)}</span>
      <span className="qzk-analysis-input-line-note">{note ? note(analysisRowPolicyNote(inputs)) : analysisRowPolicyNote(inputs)}</span>
      {ranged && held && !inputs.policy.offered && datasetId !== null && (
        <Button size="sm" onClick={() => updateItem(datasetId, { rowRange: null }, worksheetOwner(useAnalysisSelection.getState()) ?? undefined)}>Clear row range</Button>
      )}
    </div>
  );
}
