// Fit-curve records that are NOT results the user ran: the Quick Fit gadget's.
//
// Quick Fit refits live as an ROI moves, so a preview must not create a Library result, mark the workspace changed or take
// an undo step. Its curve is still saved with the figure as rows only, and a reopened project names it and draws it smooth
// only from a record (lib/fitCurveRecord.ts). So the record is HELD here, outside the store, and written into a saved file
// only when the saved figure shows exactly that curve (its rows hash to the record's digest, on the same dataset): when the
// workspace is saved or autosaved with the overlay on the plot. On open the held records are taken OUT of the result
// catalog again, so they are never listed anywhere. No new saved key: the record is an ordinary analysis result
// (producer `quick-fit-curve`; an older release lists it as a generic result and keeps it).

import type { AnalysisResult } from "./analysisResult";
import { curveDigest, fitCurveResult, QUICK_FIT_PRODUCER, type FitCurveRecordInput } from "./fitCurveRecord";

const held = new Map<string, AnalysisResult>();

/** Keep the record of the curve just drawn (replaces the record of the same dataset and Y). */
export function holdFitRecord(input: FitCurveRecordInput): void {
  const result = fitCurveResult(input);
  held.set(result.id, result);
}

export const heldFitRecords = (): AnalysisResult[] => [...held.values()];

/** `results` without the held-kind records, which are moved into the held set (an opened project's). */
export function takeUnlistedFitRecords(results: AnalysisResult[]): AnalysisResult[] {
  const keep: AnalysisResult[] = [];
  for (const r of results) {
    if (r.producer.id === QUICK_FIT_PRODUCER.id) held.set(r.id, r);
    else keep.push(r);
  }
  return keep.length === results.length ? results : keep;
}

/** `datasetId` null: a window that follows the active worksheet; the rows' digest then decides alone. */
interface Drawn { datasetId: string | null; y: readonly (number | null | undefined)[] }

/** `results` plus every held record whose curve is among `drawn` (the fit overlays a save writes). */
export function withHeldFitRecords(results: AnalysisResult[], drawn: readonly Drawn[]): AnalysisResult[] {
  if (held.size === 0 || drawn.length === 0) return results;
  const extra = [...held.values()].filter((r) => {
    const digest = (r.parameters as { digest?: unknown } | undefined)?.digest;
    const own = r.plotBindings?.[0]?.datasetId;
    return typeof digest === "string" && drawn.some((d) => (d.datasetId === null || d.datasetId === own) && curveDigest(d.y) === digest)
      && !results.some((x) => x.id === r.id);
  });
  return extra.length ? [...results, ...extra] : results;
}
