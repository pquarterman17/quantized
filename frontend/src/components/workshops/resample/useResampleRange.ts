// The Resample window's subset range (toolId "resample" = the window id). A range reads ONE worksheet (row numbers
// mean different points on two), so the section is offered for a single ticked dataset and a range left in the slot
// when more are ticked is refused, never applied to some and not others. A reopened result puts its recorded range
// back; one that no longer fits is refused by the resample's own range predicate (lib/signalRange).

import { useEffect, useMemo, useRef } from "react";

import { signalRangeOf, signalRangeParse, signalRangeSet, rangeAsItem, type SignalRange } from "../../../lib/signalRange";
import type { Dataset } from "../../../lib/types";
import { useAnalysisSelection } from "../../../store/analysisSelection";
import { useToolAnalysisSelection } from "../analysisselection/useToolAnalysisSelection";

export const RESAMPLE_TOOL = "resample";

export interface ResampleRange {
  /** The worksheet the range section is shown for (null with none or several ticked). */
  dataset: Dataset | null;
  range: SignalRange | undefined;
  /** Why the range cannot be used ("" = fine). */
  problem: string;
}

/** `recorded` is a reopened result's recorded `fitRange` (undefined when it has none). */
export function useResampleRange(targets: readonly Dataset[], recorded: unknown): ResampleRange {
  const selection = useToolAnalysisSelection(RESAMPLE_TOOL);
  const update = useAnalysisSelection((state) => state.updateItem);
  const dataset = targets.length === 1 ? targets[0] : null;
  const item = dataset ? selection?.items.find((entry) => entry.datasetId === dataset.id) ?? null : null;
  const [saved, savedError] = useMemo((): [SignalRange | undefined, string] => {
    try { return [signalRangeParse(recorded, "resample range"), ""]; } catch (e) { return [undefined, `The saved result's range cannot be replayed. ${e instanceof Error ? e.message : ""}`.trim()]; }
  }, [recorded]);
  const restored = useRef(false);
  const itemId = item?.datasetId;
  useEffect(() => {
    if (saved && itemId !== undefined && !restored.current) {
      restored.current = true;
      update(itemId, rangeAsItem(saved), RESAMPLE_TOOL);
    }
  }, [saved, itemId, update]);
  const anySet = !!selection?.items.some((entry) => signalRangeSet(signalRangeOf(entry)));
  const xRange = item?.range ?? null;
  const rowRange = item?.rowRange ?? null;
  const rowIds = item?.rowIds ?? null;
  const range = useMemo(() => signalRangeOf({ range: xRange, rowRange, rowIds }), [xRange, rowRange, rowIds]);
  const problem = savedError || (targets.length > 1 && anySet
    ? "A subset range reads one worksheet: row numbers mean different points on two. Clear the range or tick one dataset."
    : "");
  return { dataset, range, problem };
}
