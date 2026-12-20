// THE status word of an analysis result ("Current", "Out of date", "Source missing", ...), for every kind of result.
// The result window's badge and the Library row's "Out of date" both read THIS function, so they cannot disagree: before it
// the row judged only the stale flag and snapshot fingerprints, while the window also judged output worksheets' stale marks,
// the reflectivity fit record, the peak table and the saved fit (acceptance sweep S14, faults 5 and 6).
//
// Pure: the whole store slice it reads is passed in. Kinds, in the order they are tested: a referenced record that is not the
// one the envelope recorded; reflectivity fit; snapshot result (Distribution, Fit Y by X, ...); curve fit; peak table; and
// every other result, which is a linked output worksheet (batch integrate, Fit report sheet, baseline, ...).

import type { AnalysisResult } from "../../../lib/analysisResult";
import { SNAPSHOT_RESULT_STATUS, isSnapshotResult, snapshotResultState } from "../../../lib/analysisResultFreshness";
import { committedOutputCurrent } from "../../../lib/committedOutputCurrent";
import { FIT_REPORT_PRODUCER, reportSheetStatus } from "../../../lib/fitReportSheet";
import { rangeChangeNotes } from "../../../lib/namedRangeResultFreshness";
import type { NamedRange } from "../../../lib/namedRanges";
import { peakTableMatchesData } from "../../../lib/peakTableFit";
import { isReflFitCatalogEntry } from "../../../lib/reflFitAnalysisResult";
import { referencedRecordState } from "../../../lib/resultInputsRecord";
import { rawSourceFingerprint, sameFingerprint } from "../../../lib/textFingerprint";
import type { Dataset } from "../../../lib/types";
import { liveReflectivityFit, reflectivityFitIssues } from "./AnalysisResultRefl";

/** What the status reads from the store. */
export interface ResultStatusWorld {
  datasets: readonly Dataset[];
  analysisResults: readonly AnalysisResult[];
  /** The raw sticky stale marks (`staleDatasets`); a settled output's own mark is cleared here. */
  staleDatasets: readonly string[];
  staleFits: readonly string[];
  namedRanges: readonly NamedRange[];
}

export const OUT_OF_DATE = "Out of date";

export function analysisResultStatus(result: AnalysisResult, world: ResultStatusWorld): string {
  const { datasets, analysisResults, staleFits } = world;
  const settled = committedOutputCurrent(result, datasets); // a stale mark on an output whose source is back as computed on is cleared
  const staleDatasets = settled ? world.staleDatasets.filter((id) => !result.outputs.some((ref) => ref.datasetId === id)) : world.staleDatasets;
  const stale = !!result.stale && !settled;
  const source = datasets.find((dataset) => dataset.id === result.sources[0]?.datasetId);
  const output = datasets.find((dataset) => dataset.id === result.outputs[0]?.datasetId);
  const field = result.settingsRef?.field;
  const isPeak = field === "peakTable";
  const isFit = field === "fitSpec";
  const isRefl = field === "reflFits";
  const recordChanged = referencedRecordState(result, datasets) === "changed";
  const rangeNotes = rangeChangeNotes(result, datasets, world.namedRanges);
  if (recordChanged) return "Record changed";
  const sourceMissing = !!output && !source && result.sources.length > 0;
  const missingOutputs = result.outputs.filter((ref) => !datasets.some((dataset) => dataset.id === ref.datasetId)).length;
  // Every output counts: a reflectivity curves / bands result lists several (reflFitOutputsCommit.ts).
  const anyOutputStale = result.outputs.some((ref) => staleDatasets.includes(ref.datasetId)) || (result.outputs.length > 0 && rangeNotes.length > 0);
  if (isRefl) {
    const reflFit = liveReflectivityFit(result, datasets);
    const issues = reflectivityFitIssues(reflFit, datasets);
    // A kept curves / bands result outlives its fit record (history is bounded): its worksheets stand as written.
    const trimmed = !reflFit && !isReflFitCatalogEntry(result) && result.sources.some((ref) => datasets.some((dataset) => dataset.id === ref.datasetId));
    return (!reflFit && !trimmed) || issues.missing.length ? "Source missing"
      : missingOutputs ? "Incomplete"
      : issues.changed.length || anyOutputStale || (result.outputs.length > 0 && stale) ? OUT_OF_DATE : "Current";
  }
  if (isSnapshotResult(result)) return SNAPSHOT_RESULT_STATUS[snapshotResultState(result, datasets, analysisResults) ?? "source-missing"];
  if (isFit) {
    const spec = source?.fitSpec ?? null;
    const fingerprintStale = !!(source && !source.pending && result.sourceFingerprint && !sameFingerprint(result.sourceFingerprint, rawSourceFingerprint(source.data)));
    return !source ? "Source missing" : !spec ? "Incomplete"
      : spec.recalc === "off" ? (fingerprintStale ? "Frozen, data changed" : "Frozen")
      : staleFits.includes(source.id) || fingerprintStale ? OUT_OF_DATE : "Current";
  }
  if (isPeak) {
    const table = source?.peakTable ?? null;
    return !source ? "Source missing" : !table ? "Incomplete" : !peakTableMatchesData(table, source) ? OUT_OF_DATE : "Current";
  }
  if (sourceMissing) return "Source missing";
  if (!source || !output || missingOutputs) return "Incomplete";
  // A fit report sheet is also old when its fit was recalculated since (its sheet banner says so): the stamp of the params it holds.
  const reportOld = result.producer.id === FIT_REPORT_PRODUCER.id &&
    reportSheetStatus(output, analysisResults.map((r) => (r === result && settled ? { ...r, stale: undefined } : r)), datasets, staleDatasets)?.kind === "stale";
  return anyOutputStale || (stale && !output.derivedFrom) || reportOld ? OUT_OF_DATE : "Current";
}
