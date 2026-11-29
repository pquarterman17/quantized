// "Open in <tool>" on a result fitted over a subset range: reopen the tool on the range it recorded
// (`fitRange`, lib/analysisRangeRule's record). Applied once, after the tool's own selection exists. The
// tool's refusal predicate then refuses it, with the reason, when it no longer fits the worksheet.

import { useEffect, useRef } from "react";

import type { AnalysisSelection } from "../../../lib/analysisSelection";
import { useAnalysisSelection } from "../../../store/analysisSelection";

const pair = (v: unknown): [number, number] | null => (Array.isArray(v) && v.length === 2 && v.every((n) => typeof n === "number") ? [v[0], v[1]] : null);

export function useSeedRecordedRange(toolId: string, datasetId: string | undefined, recorded: { x?: unknown; rows?: unknown } | undefined, own: AnalysisSelection | null): void {
  const done = useRef(false);
  useEffect(() => {
    if (done.current || !recorded || !datasetId || !own?.items.some((entry) => entry.datasetId === datasetId)) return;
    done.current = true;
    const x = pair(recorded.x);
    const rows = pair(recorded.rows);
    if (x || rows) {
      useAnalysisSelection.getState().updateItem(datasetId, {
        range: x ? { lo: x[0], hi: x[1], source: "typed" } : null, rowRange: rows ? { from: rows[0], to: rows[1] } : null,
      }, toolId);
    }
  }, [toolId, datasetId, recorded, own]);
}
