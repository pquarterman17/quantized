// "Edit / Re-fit…" on a saved peak result: reopen Peaks on the subset range the table
// was fitted over (lib/peakRangeReplay), seeded as a result-rerun handoff so the window
// keeps it. A range that no longer fits is refused with the reason (Peaks does not open
// on the whole data in its place). Reopening Peaks any other way starts on the whole data.

import { peakRangeReplay } from "../lib/peakRangeReplay";
import type { Dataset } from "../lib/types";
import { seedAnalysisSelection, useAnalysisSelection } from "./analysisSelection";
import { useApp } from "./useApp";

/** Seed Peaks for a rerun of `source`'s saved table: null when Peaks may open, else the refusal. */
export function seedPeaksRerun(source: Dataset): string | null {
  const live = useApp.getState();
  const verdict = peakRangeReplay(source, source.peakTable, live.xKey);
  if (!verdict.ok) {
    live.setStatus(verdict.reason, "danger");
    return verdict.reason;
  }
  if (verdict.patch) {
    seedAnalysisSelection("peaks", "result-rerun");
    useAnalysisSelection.getState().updateItem(source.id, verdict.patch, "peaks");
  }
  return null;
}
