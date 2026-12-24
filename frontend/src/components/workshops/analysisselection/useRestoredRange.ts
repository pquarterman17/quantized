// Restore the subset range a reopened result was made over ("Open in <tool>"), once the tool's own
// selection slot exists. A range that no longer fits is refused with the reason (`block`) and the
// tool must not run on the whole data in its place; the refusal lasts until the user answers it: another
// range (the key of the tool's range changes) or "Whole data" (store/rangeReplayBlock, released by the range
// section's button). Pure of the tool: it only edits the slot through `updateItem(datasetId, patch, toolId)`.

import { useEffect, useRef, useState } from "react";

import { analysisRangeReplay, type RangeWords, type RecordedRange } from "../../../lib/analysisRangeReplay";
import type { AnalysisSelectionItem } from "../../../lib/analysisSelection";
import type { Dataset } from "../../../lib/types";
import { useAnalysisSelection } from "../../../store/analysisSelection";
import { useRangeReplayBlock } from "../../../store/rangeReplayBlock";

export function useRestoredRange(
  toolId: string, active: Dataset | null, item: AnalysisSelectionItem | null,
  recorded: RecordedRange | null, xKey: number | null, words: RangeWords, key: string,
): string | null {
  const blocked = useRangeReplayBlock((state) => state.blocked[toolId]);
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
    else useRangeReplayBlock.getState().block(toolId, key, verdict.reason);
  }, [mounted, recorded, active, item, xKey, words, key, toolId]); // `restored` makes it once
  // Another range answers the refusal for good: going back to the whole data later does not bring it back.
  useEffect(() => {
    if (blocked && blocked.key !== key) useRangeReplayBlock.getState().release(toolId);
  }, [blocked, key, toolId]);
  // The refusal belongs to this open of the tool.
  useEffect(() => () => useRangeReplayBlock.getState().release(toolId), [toolId]);
  return blocked && blocked.key === key ? blocked.reason : null;
}
