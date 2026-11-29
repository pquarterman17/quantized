// Curve Fit's live capture and its fit range. The plot capture used to hand the
// fit whatever range was lying around (a Live-fit band, an ∫ region, selected
// worksheet rows). Those are now only OFFERED by the Fit range section; a
// capture for Curve Fit carries no range of its own, and a re-seed keeps what
// the USER set on the same worksheet (typed, dragged, a template's).

import type { AnalysisSelection } from "../lib/analysisSelection";

/** Drop the pre-picked range and rows from a fresh Curve Fit capture, then
 *  carry the user's own range over from the selection it replaces. */
export function applyFitRangePolicy(fresh: AnalysisSelection, held: AnalysisSelection | null): void {
  for (const item of fresh.items) {
    const before = held?.items.find((entry) => entry.datasetId === item.datasetId);
    item.range = before?.range ?? null;
    item.rowIds = before?.rowIds ?? null;
    if (before?.rowRange) item.rowRange = before.rowRange; // absent stays absent (a palette-opened fit offers the worksheet's range)
  }
}
