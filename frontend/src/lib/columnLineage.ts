// Which column-shifts turned one `data.labels` array into the next, recorded by
// the store's column-shift guard (`store/columnRemovalRefs.ts`). A workshop or
// map view holding a column index can then follow it exactly (a move among
// same-named columns included) instead of guessing from the labels. Weakly
// keyed: nothing is retained once the dataset's old labels are gone.

import type { ColumnShift } from "./channelRemap";

const parents = new WeakMap<readonly string[], { from: readonly string[]; shift: ColumnShift }>();

export function noteColumnShift(from: readonly string[] | undefined, to: readonly string[] | undefined, shift: ColumnShift): void {
  if (from && to && from !== to) parents.set(to, { from, shift });
}

/** The shifts leading from `from` to `to`, oldest first, or null when no recorded chain joins them. */
export function columnShiftsBetween(from: readonly string[], to: readonly string[]): ColumnShift[] | null {
  const out: ColumnShift[] = [];
  for (let at = to; at !== from; ) {
    const step = parents.get(at);
    if (!step) return null;
    out.unshift(step.shift);
    at = step.from;
  }
  return out;
}
