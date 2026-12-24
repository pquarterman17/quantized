// The Signal Processing window's subset range: the range the shared section drives (toolId = the window's id), read
// through the tool's OWN selection slot, and the analysis-view subset it keeps (lib/signalRange). One hook for the
// recipe bodies, the filters and the spectrogram, which all sit in the one window.

import { useCallback, useEffect, useMemo } from "react";

import { rangeAsItem, rangedInput, signalRangeOf, signalRangeSet, type RangedInput, type SignalRange } from "../../../lib/signalRange";
import type { Dataset } from "../../../lib/types";
import { toolSelectionOf, useAnalysisSelection } from "../../../store/analysisSelection";
import { useToolAnalysisSelection } from "../analysisselection/useToolAnalysisSelection";

/** The window id, which is also the range tool's id. */
export const SIGNAL_TOOL = "signal-processing";

export interface SignalRangeState {
  range: SignalRange | undefined;
  /** The subset (null with no range, or when it is refused). */
  ranged: RangedInput | null;
  /** Why the range cannot be applied ("" = it can, or none is set). */
  refusal: string;
  /** The tool's selection exists for this worksheet (a restore can be applied). */
  ready: boolean;
  /** Put a recorded range back (a result's "Edit / rerun"): the section then shows it and the tool reads it. */
  restore: (range: SignalRange) => void;
}

/** Mount ONCE, in the window itself: a fresh open starts on the whole data, and this seeds (and clears) the tool's
 *  selection slot. The bodies that come and go inside the window (filters, spectrogram) only READ it through
 *  `useSignalRange`, so picking another operation keeps the range. */
export function useSignalRangeSeed(): void {
  useToolAnalysisSelection(SIGNAL_TOOL);
}

/** The window's range and its subset; `need` is the fewest points the picked operation reads. Read-only. */
export function useSignalRange(active: Dataset | null, need: number): SignalRangeState {
  const selection = useAnalysisSelection((state) => toolSelectionOf(state, SIGNAL_TOOL));
  const update = useAnalysisSelection((state) => state.updateItem);
  const item = active ? selection?.items.find((entry) => entry.datasetId === active.id) ?? null : null;
  // The tool's X is the worksheet's own X column, whatever the plot shows.
  const itemId = item?.datasetId;
  const itemXKey = item?.xKey;
  useEffect(() => {
    if (itemId !== undefined && itemXKey !== null) update(itemId, { xKey: null }, SIGNAL_TOOL);
  }, [itemId, itemXKey, update]);
  const xRange = item?.range ?? null;
  const rowRange = item?.rowRange ?? null;
  const rowIds = item?.rowIds ?? null;
  const range = useMemo(() => signalRangeOf({ range: xRange, rowRange, rowIds }), [xRange, rowRange, rowIds]);
  const ready = item !== null;
  const restore = useCallback((saved: SignalRange) => {
    if (itemId !== undefined) update(itemId, rangeAsItem(saved), SIGNAL_TOOL);
  }, [itemId, update]);
  return useMemo(() => {
    if (!active || !signalRangeSet(range)) return { range, ranged: null, refusal: "", ready, restore };
    try {
      return { range, ranged: rangedInput(active, range, need, "signal range"), refusal: "", ready, restore };
    } catch (error) {
      return { range, ranged: null, refusal: error instanceof Error ? error.message : "The signal range cannot be applied.", ready, restore };
    }
  }, [active, range, need, ready, restore]);
}
