// Durable "out of date" state for analysis results (PR #554 review).
//
// `staleDatasets` is session state: the recalc engine marks outputs stale when
// a source changes, and hydration starts every load from an empty list. A
// result whose output was stale when saved would therefore reopen as
// "Current" while holding values computed from the old source. Instead each
// saved envelope records a fingerprint of its sources' data AS OF ITS
// OUTPUT'S LAST COMPUTATION, plus `stale: true` while the output is known
// stale; on load the parser re-derives the stale outputs from both. Checking
// the fingerprint against the loaded data also catches a source that changed
// after the save (a merged or hand-edited file). Files without the fields
// (saved before this) read as current, exactly as they did.
//
// Pure: the parser runs this inside lib/workspaceParse.worker.ts too.

import type { AnalysisResult } from "./analysisResult";
import { isCommittedOutputResult } from "./committedOutputGraph";
import { dataFingerprint } from "./dataFingerprint";
import { rawSourceFingerprint, sameFingerprint, textFingerprint } from "./textFingerprint";
import { DOE_DESIGN_RESULT, PROFILER_RESULT, TOOL_RESULT_NOUN, TOOL_RESULT_PRODUCERS, doeDesignFingerprint, doeDesignRecipe, profilerFitState } from "./toolResultKinds";
import { rangeChangeNotes } from "./namedRangeResultFreshness";
import { peakTableMatchesData } from "./peakTableFreshness";
import { analysisData } from "./rowstate";
import type { DataStruct, Dataset } from "./types";
import { williamsonHallBatchPeakBindingsMatch } from "./williamsonHallBatchBinding";
import { williamsonHallPeakBindingMatches } from "./williamsonHallRecipe";

// The content hash moved to lib/dataFingerprint.ts (a dependency-free module the
// figure documents' analysis overlays share); re-exported for existing callers.
export { dataFingerprint } from "./dataFingerprint";

/** Statistical tools run on the analysis view, not raw worksheet arrays.
 * Include exclusions and filters by hashing that exact derived view. */
export function analysisDataFingerprint(dataset: Dataset): string {
  const view = analysisData(dataset) ?? dataset.data;
  return `${dataFingerprint(view)}:${analysisSchemaHash(view, dataset)}${textFingerprint(view.metadata)}`;
}

/** The meaning of a view's columns (labels, units, categorical levels, X name, channel types) as 8 hex digits: part of the
 *  whole view's fingerprint above and of a recorded window's (lib/recordedXWindowRows.ts). */
export function analysisSchemaHash(view: DataStruct, dataset: Dataset): string {
  const semantics = JSON.stringify({
    labels: view.labels,
    units: view.units,
    catLevels: view.cat_levels ?? null,
    levelOrder: view.level_order ?? null,
    xName: view.metadata?.["x_column_name"] ?? null,
    channelTypes: dataset.channelTypes ?? null,
  });
  let schema = 0x811c9dc5;
  for (let index = 0; index < semantics.length; index++) {
    schema = Math.imul(schema ^ semantics.charCodeAt(index), 0x01000193);
  }
  return (schema >>> 0).toString(16).padStart(8, "0");
}
/** True when a linked output's recipe reads the source's ANALYSIS VIEW
 *  (`inputRows: "analysis-view"`, Signal Processing's "Use excluded/filtered
 *  rows" off). Its numbers then depend on the source's exclusions and Data
 *  Filter, which the raw-data hash cannot see. A full-worksheet recipe is
 *  unaffected by them and keeps the raw-data hash (so old files read as before). */
export function outputReadsAnalysisView(result: AnalysisResult, byId: ReadonlyMap<string, Dataset>): boolean {
  return result.outputs.some((ref) => byId.get(ref.datasetId)?.analysisRecipe?.inputRows === "analysis-view");
}

/** Marks a per-source hash taken over the analysis view. The prefix makes the
 *  kind part of the stored value, so a fingerprint saved before analysis-view
 *  outputs were hashed this way (no prefix: the raw-data hash) is still
 *  compared against the raw data and is not flagged stale for no reason. */
export const VIEW_FINGERPRINT_PREFIX = "v~";

/** The result's sources' fingerprint, or null when it can't be judged (a
 *  source or output missing, or a lazily loaded book still pending, whose
 *  data is only a preview). `kind` defaults to what the outputs' recipes say
 *  (the analysis view for an analysis-view recipe, the raw data otherwise);
 *  the load-side scan passes the kind the STORED value was taken with. Shared
 *  with lib/analysisResultStaleLoad.ts so both sides hash the same thing. A
 *  result with several outputs uses the analysis view when ANY of them reads
 *  it (Signal Processing writes one output; this is the conservative choice). */
export function sourcesFingerprint(
  result: AnalysisResult,
  byId: ReadonlyMap<string, Dataset>,
  kind: "view" | "raw" = outputReadsAnalysisView(result, byId) ? "view" : "raw",
): string | null {
  const refs = [...result.sources, ...result.outputs].map((ref) => byId.get(ref.datasetId));
  if (result.sources.length === 0 || refs.some((dataset) => !dataset || dataset.pending)) return null;
  return result.sources.map((ref) => {
    const source = byId.get(ref.datasetId)!;
    return kind === "view" ? `${VIEW_FINGERPRINT_PREFIX}${analysisDataFingerprint(source)}` : rawSourceFingerprint(source.data);
  }).join(":");
}

/** Producers whose envelope owns its result tables outright (no linked
 *  output worksheet): their freshness is judged by `snapshotResultState`. */
export function isSnapshotResult(result: AnalysisResult): boolean {
  return result.producer.id === "statistical-test" || result.producer.id === "distribution-analysis" ||
    result.producer.id === "fit-y-by-x" || result.producer.id === "variability-analysis" ||
    result.producer.id === "fit-model" ||
    result.producer.id === "outlier-screening" || result.producer.id === "multivariate-analysis" ||
    result.producer.id === "analysis-batch" || result.producer.id === "williamson-hall" ||
    result.producer.id === "williamson-hall-batch" || TOOL_RESULT_PRODUCERS.includes(result.producer.id);
}

/** One source's snapshot fingerprint: the analysis view, except a saved
 *  design, which hashes its design columns only (lib/toolResultKinds). */
export function snapshotFingerprint(result: AnalysisResult, dataset: Dataset): string {
  if (result.producer.id !== DOE_DESIGN_RESULT) return analysisDataFingerprint(dataset);
  const recipe = doeDesignRecipe(result);
  return recipe ? doeDesignFingerprint(recipe.designColumns, dataset) : "doe~no-recipe";
}

/** A snapshot needs no worksheet only when its saved question is a
 *  statistical power analysis. Every other snapshot was computed from a source
 *  worksheet, so one that has lost (or never carried) its source reference is
 *  source-missing — never "current" by default. */
export function snapshotResultSourceless(result: AnalysisResult): boolean {
  return result.producer.id === "statistical-test" && result.parameters?.["testId"] === "power";
}

export type SnapshotResultState = "current" | "out-of-date" | "pending" | "source-missing";

/** The single freshness authority for snapshot results, shared by the result
 *  panel's status/gates/diagnostics and the report handoff. A result is
 *  current only when every source is present and fully loaded, the envelope
 *  carries a fingerprint, it was not saved stale, and that fingerprint matches
 *  the exact analysis view now. A lazily loaded source is only a preview, so
 *  it can't be judged: `pending`, not current. */
export function snapshotResultState(
  result: AnalysisResult,
  datasets: readonly Dataset[],
  /** The project's results: a profile is judged against its Fit Model result.
   *  Without them a profile is never "current" (pending). */
  results?: readonly AnalysisResult[],
): SnapshotResultState {
  if (result.producer.id === PROFILER_RESULT) {
    if (results && profilerFitState(result, results) === "missing") return "source-missing";
    const state = datasetSnapshotState(result, datasets);
    if (state !== "current") return state;
    return !results ? "pending" : profilerFitState(result, results) === "changed" ? "out-of-date" : "current";
  }
  return datasetSnapshotState(result, datasets);
}

function datasetSnapshotState(result: AnalysisResult, datasets: readonly Dataset[], withRanges = true): SnapshotResultState {
  if (snapshotResultSourceless(result) && result.sources.length === 0) {
    return result.stale ? "out-of-date" : "current";
  }
  if (result.sources.length === 0) return "source-missing";
  const sources = result.sources.map((ref) => datasets.find((dataset) => dataset.id === ref.datasetId));
  if (sources.some((dataset) => !dataset)) return "source-missing";
  if (sources.some((dataset) => dataset!.pending)) return "pending";
  if (result.stale || !result.sourceFingerprint) return "out-of-date";
  const now = sources.map((dataset) => snapshotFingerprint(result, dataset!)).join(":");
  if (!sameFingerprint(result.sourceFingerprint, now)) return "out-of-date";
  // A named range it read moved (a retarget changes no data, so the fingerprint cannot see it).
  if (withRanges && rangeChangeNotes(result, datasets).length) return "out-of-date";
  if (result.producer.id === "williamson-hall" && !williamsonHallPeakBindingMatches(result, sources[0]!)) {
    return "out-of-date";
  }
  if (result.producer.id === "williamson-hall-batch" && !williamsonHallBatchPeakBindingsMatch(result, sources as Dataset[])) {
    return "out-of-date";
  }
  return "current";
}

/** Is the result's source data (or, for a Williamson-Hall result, its peak table) different from what it was saved
 *  on? Unlike `snapshotResultState` it ignores a named range that moved, so the panel can say which of the two it is. */
export const snapshotDataOutOfDate = (result: AnalysisResult, datasets: readonly Dataset[]): boolean =>
  datasetSnapshotState(result, datasets, false) === "out-of-date";

export const SNAPSHOT_RESULT_STATUS: Readonly<Record<SnapshotResultState, string>> = {
  "current": "Current", "out-of-date": "Out of date", "pending": "Pending", "source-missing": "Source missing",
};

/** Diagnostics for a non-current snapshot. A present-but-deleted source is
 *  already reported generically by its reference, so it adds nothing here. */
export function snapshotResultDiagnostics(result: AnalysisResult, state: SnapshotResultState, rangeOnly = false): string[] {
  // The source data is as saved: only a named range moved, which `rangeChangeNotes` says (the panel adds it).
  if (rangeOnly && state === "out-of-date") return [];
  const kindNoun = TOOL_RESULT_NOUN[result.producer.id];
  if (kindNoun) return toolResultDiagnostics(result, state, kindNoun);
  const noun = result.producer.id === "distribution-analysis" ? "distribution analysis"
    : result.producer.id === "fit-y-by-x" ? "Fit Y by X analysis"
      : result.producer.id === "fit-model" ? "Fit Model analysis"
      : result.producer.id === "variability-analysis" ? "variability analysis"
        : result.producer.id === "outlier-screening" ? "outlier screen"
          : result.producer.id === "multivariate-analysis" ? "multivariate analysis"
            : result.producer.id === "analysis-batch" ? "analysis batch" : "statistical test";
  const namedNoun = result.producer.id === "williamson-hall" ? "Williamson–Hall result"
    : result.producer.id === "williamson-hall-batch" ? "Williamson–Hall comparison" : noun;
  if (state === "pending") return [`Load the full source worksheet to verify this ${namedNoun}.`];
  if (state === "source-missing") {
    return result.sources.length ? [] : [`This saved ${namedNoun} no longer references its source worksheet and cannot be verified.`];
  }
  if (state !== "out-of-date") return [];
  return [result.sourceFingerprint
    ? `The source data${result.producer.id === "williamson-hall" || result.producer.id === "williamson-hall-batch" ? " or fitted peak table" : ""} changed after this ${namedNoun}. Run it again before using these values.`
    : `This saved ${namedNoun} has no source fingerprint and cannot be verified.`];
}

function toolResultDiagnostics(result: AnalysisResult, state: SnapshotResultState, noun: string): string[] {
  const profile = result.producer.id === PROFILER_RESULT;
  if (state === "pending") return [`Load the full source worksheet to verify this ${noun}.`];
  if (state === "source-missing") {
    return profile ? ["The Fit Model result this profile evaluated was deleted (or is not in this project), so it cannot be verified."]
      : result.sources.length ? [] : [`This saved ${noun} no longer references its source worksheet and cannot be verified.`];
  }
  if (state !== "out-of-date") return [];
  return [!result.sourceFingerprint ? `This saved ${noun} has no source fingerprint and cannot be verified.`
    : profile ? "The Fit Model result or its source data changed after this profile. Profile the model again before using these values."
      : result.producer.id === DOE_DESIGN_RESULT ? "A design column of the design worksheet was edited, renamed or removed after this design was saved."
        : `The source data changed after this ${noun}. Run it again before using these values.`];
}

function snapshotSourcesFingerprint(result: AnalysisResult, byId: ReadonlyMap<string, Dataset>): string | null {
  if (result.sources.length === 0) return null;
  const sources = result.sources.map((ref) => byId.get(ref.datasetId));
  if (sources.some((dataset) => !dataset || dataset.pending)) return null;
  return sources.map((dataset) => snapshotFingerprint(result, dataset!)).join(":");
}

/** Save side: stamp each envelope with the freshness the reopened file needs.
 *  A current result records its sources' fingerprint now; a stale one keeps
 *  the fingerprint from its output's last computation and says `stale`. */
export function stampAnalysisResults(
  results: readonly AnalysisResult[],
  datasets: readonly Dataset[],
  staleDatasets: readonly string[],
  staleFits: readonly string[] = [],
): AnalysisResult[] {
  const byId = new Map(datasets.map((dataset) => [dataset.id, dataset]));
  const stamped = results.map(({ stale: wasStale, ...result }): AnalysisResult => {
    // Inline tables are source-only snapshots: there is no linked
    // output for the recalc graph to mark. Never refresh their fingerprint
    // merely because the project is being saved; that would silently bless
    // old numbers after the source changed. Only running the test again
    // creates a new current result.
    if (isSnapshotResult(result)) {
      // Once stale, always stale: only a new run creates a current result.
      if (wasStale) return { ...result, stale: true as const };
      // No fingerprint means the numbers were never tied to a data state;
      // stamping today's would bless them against whatever the data is now.
      if (!result.sourceFingerprint) {
        return snapshotResultSourceless(result) && result.sources.length === 0
          ? result : { ...result, stale: true as const };
      }
      const fingerprint = snapshotSourcesFingerprint(result, byId);
      return fingerprint && !sameFingerprint(result.sourceFingerprint, fingerprint) ? { ...result, stale: true as const } : result;
    }
    // A peak result has no linked output and its Dataset.peakTable carries the
    // fit-time fingerprint. Do not stamp a second, generic fingerprint that
    // no load-side path can use and that suggests this source-only result is
    // governed by the linked-output recalc graph.
    if (result.settingsRef?.field === "peakTable") {
      const { sourceFingerprint: _unused, ...peakResult } = result;
      const source = byId.get(result.settingsRef.datasetId);
      return source?.peakTable && !peakTableMatchesData(source.peakTable, source)
        ? { ...peakResult, stale: true }
        : peakResult;
    }
    if (result.settingsRef?.field === "fitSpec") {
      if (staleFits.includes(result.settingsRef.datasetId)) {
        return { ...result, stale: true };
      }
    }
    // A committed output (no recipe, never recomputed in place) that went stale
    // stays stale until its tool writes a new one; an Undo of a replace brings
    // its envelope back marked (store/analysisOutputReplace.ts, lane RO).
    if (wasStale && isCommittedOutputResult(result)) return { ...result, stale: true };
    if (result.outputs.some((ref) => staleDatasets.includes(ref.datasetId))) return { ...result, stale: true };
    const fingerprint = sourcesFingerprint(result, byId);
    return fingerprint ? { ...result, sourceFingerprint: fingerprint } : result;
  });
  // A profile goes stale with its Fit Model result (judged after that result
  // was stamped). A deleted one is "source missing", not stale: an Undo may
  // bring it back.
  return stamped.map((result) => result.producer.id === PROFILER_RESULT && !result.stale &&
    profilerFitState(result, stamped) === "changed" ? { ...result, stale: true as const } : result);
}
