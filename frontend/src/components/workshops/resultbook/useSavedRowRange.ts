// The row window a snapshot of `producerId` on `active` would be SAVED under, reactive: the tool panel keys its live
// result with it (lib/snapshotResultKey `rangedSnapshotKey`, the function the save also builds its key with), so a save
// under a range reads "Saved" afterwards, and clearing the range reads "Not saved" for the unranged question.
// `snapshotSaveRange` is the save's own range (producers that do not read a range get none; a range whose rows are
// gone is refused there and reads as none here). A result that read SELECTED rows cannot be saved at all (the save
// refuses it): its key is a window no saved result can hold, so it never reads as the unranged result being "Saved".

import type { RowRange } from "../../../lib/rowRange";
import type { Dataset } from "../../../lib/types";
import { useAnalysisSelection } from "../../../store/analysisSelection";
import { SELECTED_ROWS_REFUSAL, snapshotSaveRange, X_RANGE_REFUSAL } from "../../../store/savedRowRange";

const UNSAVABLE: RowRange = { from: -1, to: -1 };

const savedRangeOf = (producerId: string, active: Dataset | null): RowRange | null => {
  if (!active || active.pending) return null;
  const { range, refusal } = snapshotSaveRange(producerId, active, "this result");
  return refusal === SELECTED_ROWS_REFUSAL || refusal === X_RANGE_REFUSAL ? UNSAVABLE : range;
};

export function useSavedRowRange(producerId: string, active: Dataset | null): RowRange | null {
  // Re-render when the window this result would be saved under changes; the value itself comes from the save's reader.
  useAnalysisSelection(() => {
    const r = savedRangeOf(producerId, active);
    return r ? `${r.from}:${r.to}` : "";
  });
  return savedRangeOf(producerId, active);
}
