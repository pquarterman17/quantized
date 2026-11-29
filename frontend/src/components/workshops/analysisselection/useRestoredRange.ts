// Restore the subset range a reopened result was made over ("Open in <tool>"), once the tool's own
// selection slot exists. A range that no longer fits is refused with the reason (`block`) and the
// tool must not run on the whole data in its place; the refusal lasts until the user chooses another
// range (the key of the tool's range changes). Pure of the tool: it only edits the slot through
// `updateItem(datasetId, patch, toolId)`.

import { useEffect, useRef, useState } from "react";

import { analysisRangeReplay, type RangeWords, type RecordedRange } from "../../../lib/analysisRangeReplay";
import type { AnalysisSelectionItem } from "../../../lib/analysisSelection";
import type { Dataset } from "../../../lib/types";
import { useAnalysisSelection } from "../../../store/analysisSelection";

export function useRestoredRange(
  toolId: string, active: Dataset | null, item: AnalysisSelectionItem | null,
  recorded: RecordedRange | null, xKey: number | null, words: RangeWords, key: string,
): string | null {
  const [blocked, setBlocked] = useState<{ key: string; reason: string } | null>(null);
  const restored = useRef(false);
  // The tool's own mount clears and re-seeds its slot (useToolAnalysisSelection): the item of the FIRST render
  // may be a stale one from an earlier open. Restore only from a render after that mount.
  const [mounted, setMounted] = useState(false);
  useEffect(() => setMounted(true), []);
  useEffect(() => {
    if (!mounted || !recorded || !active || !item || restored.current) return;
    restored.current = true;
    const verdict = analysisRangeReplay(active, recorded, xKey, words);
    if (verdict.ok) useAnalysisSelection.getState().updateItem(active.id, verdict.patch, toolId);
    else setBlocked({ key, reason: verdict.reason });
  }, [mounted, recorded, active, item]); // eslint-disable-line react-hooks/exhaustive-deps
  return blocked && blocked.key === key ? blocked.reason : null;
}
