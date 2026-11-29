// A blocked "Review inputs" must not sit above a result that is not for the current picks. Every own-pick statistics
// panel calls the ONE predicate `resultBlocked(inputs)` and, when it holds, shows this note instead of the result
// (fail closed: the stale result is hidden, never labelled for a column the picks no longer name).

import type { AnalysisInputs } from "../../../lib/analysisInputs";

/** True when the inputs are refused (`null` = a tool that reads no worksheet data: never blocked). */
export const resultBlocked = (inputs: AnalysisInputs | null): boolean => inputs !== null && !inputs.ok;

export default function BlockedResultNote() {
  return (
    <div className="qzk-ds-meta" role="status" data-testid="result-blocked" style={{ marginTop: 10, color: "var(--text-faint)" }}>
      No result is shown: the inputs above are blocked. Fix the picks to run again.
    </div>
  );
}
