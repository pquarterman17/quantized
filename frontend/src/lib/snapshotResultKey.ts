// The duplicate-save key for snapshot results (lane RL3). Distribution, Fit Y
// by X, Variability, Outlier screening and Multivariate each save a result
// that owns its tables (no output worksheet). "The same computation" is, as for
// committed outputs, BY VALUE: producer + source id + the source's analysis-view
// fingerprint + the question the tool answered. This reuses
// `committedOutputKey` (lib/committedOutput.ts) so there is one key shape.
//
// The key is derived from the recipe a result already stores in
// `parameters.recipe`, never from a stored key field, so results from files
// saved before this module existed are recognised too. View-only choices (the
// multivariate score axes, a Rosner `k` under MAD) are not part of the question.
//
// Statistical tests are deliberately absent: each Run is a new run. Time
// series, DOE (design and effects) and Profiler results key like the rest
// (lib/toolResultKinds.ts).

import type { AnalysisResult } from "./analysisResult";
import { committedOutputKey, type CommitSettings } from "./committedOutput";
import { readRecordedRowRange, ROW_RANGE_PARAM, withRowRange } from "./inputRowRange";
import { readRecordedXRange, withXRange, X_RANGE_PARAM, type RecordedXRange } from "./savedXRange";
import type { RowRange } from "./rowRange";
import { distributionRecipe, type DistributionRecipe } from "./distributionAnalysisResult";
import { fitModelRecipe, termKey, type FitModelRecipe } from "./fitModelRecipe";
import { fitYByXRecipe, type FitYByXMode, type FitYByXRecipe } from "./fitYByXAnalysisResult";
import { multivariateRecipe, type MultivariateRecipe } from "./multivariateAnalysisResult";
import { outlierScreeningRecipe, type OutlierScreeningRecipe } from "./outlierScreeningAnalysisResult";
import { variabilityRecipe, type VariabilityRecipe } from "./variabilityAnalysisResult";
import {
  CLUSTER_RESULT, DOE_DESIGN_RESULT, DOE_EFFECTS_RESULT, PROFILER_RESULT, TIME_SERIES_RESULT, clusterQuestion, clusterRecipe,
  doeDesignQuestion, doeDesignRecipe,
  doeEffectsQuestion, doeEffectsRecipe, profilerQuestion, profilerRecipe, timeSeriesQuestion, timeSeriesRecipe,
} from "./toolResultKinds";

export const distributionQuestion = (r: DistributionRecipe): CommitSettings => ({
  col: r.col, byCol: r.byCol, fitDist: r.fitDist, compareOpen: r.compareOpen, percentileInput: r.percentileInput,
  ciPercent: r.ciPercent ?? 95, ciBootstrap: r.ciBootstrap ?? false,
});
export const fitYByXQuestion = (r: FitYByXRecipe, mode: FitYByXMode): CommitSettings => ({
  xCol: r.xCol, yCol: r.yCol, byCol: r.byCol, order: r.order, bandInterval: r.bandInterval, mode,
});
export const variabilityQuestion = (r: VariabilityRecipe): CommitSettings => ({
  responseCol: r.responseCol, factorACol: r.factorACol, factorBCol: r.factorBCol,
});
/** Terms compare order-free and in model order; kinds only for used columns. */
export const fitModelQuestion = (r: FitModelRecipe): CommitSettings => ({
  responseCol: r.responseCol, terms: r.terms.map(termKey), center: r.center,
  kinds: Object.keys(r.kinds).sort().map((k) => `${k}:${r.kinds[k]}`),
  ...(r.textDigest ? { textDigest: r.textDigest } : {}),
});
export const outlierQuestion = (r: OutlierScreeningRecipe): CommitSettings => (
  r.method === "mad" ? { col: r.col, method: r.method, threshold: r.threshold }
    : r.method === "rosner" ? { col: r.col, method: r.method, alpha: r.alpha, k: r.k }
      : { col: r.col, method: r.method, alpha: r.alpha });
export const multivariateQuestion = (r: MultivariateRecipe): CommitSettings => ({
  method: r.method, standardize: r.standardize, columns: r.columns,
});

export function snapshotResultKey(
  producerId: string, sourceId: string, sourceFingerprint: string, question: CommitSettings,
): string {
  return committedOutputKey(producerId, sourceId, sourceFingerprint, question);
}

function savedQuestion(result: AnalysisResult): CommitSettings | null {
  switch (result.producer.id) {
    case "distribution-analysis": {
      const recipe = distributionRecipe(result);
      return recipe && distributionQuestion(recipe);
    }
    case "fit-y-by-x": {
      const recipe = fitYByXRecipe(result);
      const mode = result.parameters?.["mode"];
      return recipe && (mode === "oneway" || mode === "bivariate" || mode === "contingency")
        ? fitYByXQuestion(recipe, mode) : null;
    }
    case "variability-analysis": {
      const recipe = variabilityRecipe(result);
      return recipe && variabilityQuestion(recipe);
    }
    case "fit-model": {
      const recipe = fitModelRecipe(result);
      return recipe && fitModelQuestion(recipe);
    }
    case "outlier-screening": {
      const recipe = outlierScreeningRecipe(result);
      return recipe && outlierQuestion(recipe);
    }
    case "multivariate-analysis": {
      const recipe = multivariateRecipe(result);
      return recipe && multivariateQuestion(recipe);
    }
    case TIME_SERIES_RESULT: {
      const recipe = timeSeriesRecipe(result);
      return recipe && timeSeriesQuestion(recipe);
    }
    case CLUSTER_RESULT: {
      const recipe = clusterRecipe(result);
      return recipe && clusterQuestion(recipe);
    }
    case DOE_DESIGN_RESULT: {
      const recipe = doeDesignRecipe(result);
      return recipe && doeDesignQuestion(recipe);
    }
    case DOE_EFFECTS_RESULT: {
      const recipe = doeEffectsRecipe(result);
      return recipe && doeEffectsQuestion(recipe);
    }
    case PROFILER_RESULT: {
      const recipe = profilerRecipe(result);
      return recipe && profilerQuestion(recipe);
    }
    default: return null;
  }
}

/** The key of a snapshot of `question` over `sourceId`, under the row window it was (or would be) saved with. THE one
 *  function both sides build it with: the tool panel's LIVE key (is this computation already saved?) and the save's key
 *  (store/snapshotResultSave.ts), so a ranged save cannot read "Not saved" afterwards. An unranged question's key is
 *  byte-identical to `snapshotResultKey` alone. */
export function rangedSnapshotKey<Q extends Record<string, unknown>>(
  producerId: string, sourceId: string, fingerprint: string, question: Q, range: RowRange | null | undefined,
  /** The X window it was read under (Time series only); part of the key beside the rows. */
  xRange?: RecordedXRange | null,
): string {
  return snapshotResultKey(producerId, sourceId, fingerprint, withXRange(withRowRange(question, range), xRange));
}

/** The key a SAVED result occupies, or null when it cannot block a new save: a
 *  result already marked stale, one without a source or fingerprint, or one
 *  whose stored recipe does not parse. */
export function savedSnapshotKey(result: AnalysisResult): string | null {
  const sourceId = result.sources[0]?.datasetId;
  if (result.stale || !sourceId || !result.sourceFingerprint) return null;
  const question = savedQuestion(result);
  // The window the result was saved under is part of its key (OG20); a malformed record reads as none.
  const range = readRecordedRowRange(result.parameters?.[ROW_RANGE_PARAM]);
  const xRange = readRecordedXRange(result.parameters?.[X_RANGE_PARAM]);
  return question ? rangedSnapshotKey(result.producer.id, sourceId, result.sourceFingerprint, question, range, xRange) : null;
}
