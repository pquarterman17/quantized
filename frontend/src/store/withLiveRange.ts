// An analysis item as a range-handle drag holds it (store/rangeDragLive), for the text that names the range.

import type { AnalysisSelectionItem } from "../lib/analysisSelection";
import type { RangeLive } from "./rangeDragLive";

/** `item` with its X range where a drag holds it (for the text that names the range -- the header line and the section's
 *  title -- never for what a run reads or what the plot draws). Unchanged when no drag of this tool's range is under way. */
export function withLiveRange<T extends Pick<AnalysisSelectionItem, "range" | "rowRange">>(item: T, live: RangeLive | null): T {
  if (!live || !item.range || item.rowRange) return item;
  return { ...item, range: { ...item.range, lo: Number(live.lo.toPrecision(6)), hi: Number(live.hi.toPrecision(6)) } };
}
