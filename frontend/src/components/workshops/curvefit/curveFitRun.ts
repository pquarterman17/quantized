// Curve Fit: the request half of "Guess" and "Fit", split out of useCurveFit
// (which sat at 499 of 500 lines) so the hook can sit on the workbench shell.
// Nothing here is React: the hook passes the state it owns in and gets the
// result back. A VALIDATION failure (nothing to fit, a bad start table, a
// worksheet that changed under the request) is a `FitRefusal`; the backend
// failing is any other Error. The panel shows them through WorkbenchMessage
// as a refusal and an error respectively.

import "../../../store/moreActionsReady";
import { dataSpan } from "../../../lib/fitIllDetermined";
import { dropGapRows } from "../../../lib/api/finitePairs";
import { fitModel } from "../../../lib/api";
import { autoGuessFor, displayFit, fitOverlayColumn, fitRowsOf } from "../../../lib/fitCurve";
import { activeRowIndices, droppedRows } from "../../../lib/rowstate";
import type { FitModel, FitOverlay, FitWeighting } from "../../../lib/types";
import { publishFitAnalysisResult } from "../../../store/publishFitAnalysisResult";
import { useApp } from "../../../store/useApp";
import { toast } from "../../../store/toasts";
import { fitStepParams, selectedFitData, throwFitSelectionRefusal } from "../../../lib/fitselection";
import { withDenseModel } from "../../../lib/fitDenseModel";
import { activeCorrectionNames, fitSpecFrom, fullPlottedX } from "../../../lib/fitselectionActions";
import { bindFitRowIdentity } from "../../../lib/fitRowIdentity";
import { autoStartRows, boundsForWire, rowsAreDefault, type FitParamRow } from "../../../lib/fitParams";
import { dyForFit, weightRequestFields } from "../../../lib/fitweights";
import { holdsChosen } from "../../../lib/fitHolds";
import { fitResolution, sansQRefusal, smearingSentence } from "../../../lib/fitResolution";
import { useAnalysisSelection, toolSelectionOf } from "../../../store/analysisSelection";
import { rememberCurveFitOverlay } from "../../../store/curveFitOverlay";
import { recordRecentModel } from "../../../lib/fitModelPicker";
import { Refusal as FitRefusal } from "../workbench/refusal";
import { parseFitStarts } from "./fitStarts";
import { baselineVariantOf, fittedStatus, isLinearFamily, offsetShare, statusResult } from "./curveFitStatus";
import { isSinglePeakModel } from "./fitRange";
import { fitRangeRecord, fitRangeRefusal } from "../../../lib/analysisRangeRule";
import { watchFitHistory } from "../../../store/curveFitRemove";
import { fitOverlayName } from "../../../lib/fitOverlayStyle";
import { weightSummary as summarizeWeight } from "./fitWeightSummary";
import { fittedWeighting, retainFitted, type Fitted } from "../../../store/curveFitSession";

/** The fit cannot run on these inputs (as opposed to the backend failing). */
export { FitRefusal };

/** Resolved inputs for one run: what both Guess and Fit read. */
async function prepare(activeId: string, modelName: string) {
  // #38 deferred edge: never guess/fit against the small preview — resolve the
  // dataset's full data first (no-op if it isn't pending), then re-derive x/y
  // from the RESOLVED dataset and the selection as it is NOW (the user may
  // have changed the plotted channels while a lazy Origin book was loading).
  const ds = await useApp.getState().resolveDataset(activeId);
  if (!ds) return null;
  const state = useApp.getState();
  const seed = useAnalysisSelection.getState();
  const runSelection = toolSelectionOf(seed, "curvefit")?.items.find((item) => item.datasetId === ds.id);
  const runXKey = runSelection?.xKey ?? state.xKey;
  const runYKeys = runSelection?.yKeys ?? state.yKeys;
  // One predicate for every fit mode (lib/analysisRangeRule): a range that cannot apply refuses, never widens.
  const badRange = fitRangeRefusal(runSelection, ds.data.time.length);
  if (badRange) throw new FitRefusal(badRange);
  const localXy = selectedFitData(ds, runXKey, runYKeys, state.seriesOrder, runSelection, "read"); // "read": a limited curve is fitted on exactly its rows, laid back by `sourceRows` below
  if (!localXy) {
    try {
      return throwFitSelectionRefusal(ds, runXKey, runYKeys, state.seriesOrder, runSelection, "read");
    } catch (e) {
      throw new FitRefusal(e instanceof Error ? e.message : "nothing to fit");
    }
  }
  const fitXKey = localXy.xKey; // recorded X = the one the points came from (the Y's own X)
  const badQ = sansQRefusal(ds, modelName, fitXKey);
  if (badQ) throw new FitRefusal(badQ);
  const pairs = dropGapRows(localXy.x, localXy.y);
  if (pairs.x.length === 0) throw new FitRefusal("no finite X/Y pairs are available to fit");
  if (!pairs.complete) toast(`${pairs.n - pairs.keep.length} of ${pairs.n} rows are gaps; they were excluded from the fit.`);
  const n = ds.data.time.length;
  const kept = localXy.sourceRows ?? activeRowIndices(n, droppedRows(ds)); // the overlay is laid back onto these
  const rows = fitRowsOf(pairs.keep, kept, n);
  // x/y go by handle (lib/fitSource); a large fit comes back as a display curve
  const source = { data: ds.data, xKey: fitXKey, yKey: localXy.yKey };
  return { ds, localXy, fitXKey, pairs, n, kept, rows, source, runSelection };
}

/** Auto-guess starting values (no statistics: a "guess only" result). */
export async function guessFit(activeId: string, modelName: string): Promise<Fitted | null> {
  const p = await prepare(activeId, modelName);
  if (!p) return null;
  const g = await autoGuessFor(modelName, p.pairs.x, p.pairs.y, p.source, p.rows);
  return { result: { params: g.p0 }, fitData: null, datasetId: p.ds.id, model: modelName, xKey: p.fitXKey, yKey: p.localXy.yKey };
}

export interface FitRunArgs {
  activeId: string;
  modelName: string;
  model: FitModel | undefined;
  /** Every registry model name: the baseline variant a poor-fit hint names must be listed. */
  modelNames?: readonly string[];
  paramRows: FitParamRow[];
  weightingFor: (yKey: number) => FitWeighting;
  /** The Y uncertainty column bound to a channel (the plot's error bars), if any. */
  boundErrKey?: (yKey: number) => number | undefined;
  /** The fit is complete and recorded: show it (before the status line is written). */
  onFitted: (done: Fitted) => void;
  setWeightNote: (note: string | null) => void;
}

/** Fit, then record it (FitSpec, macro step, Library result, overlay): the
 *  commit paths are unchanged by the workbench. Resolves null when the
 *  dataset is gone. */
export async function fitOnce(a: FitRunArgs): Promise<Fitted | null> {
  const p = await prepare(a.activeId, a.modelName);
  if (!p) return null;
  const { ds, localXy, fitXKey, pairs, n, kept, rows, source } = p;
  const { modelName, model } = a;
  // Resolve weighting -> dy over the SAME analysis rows as the fit; a
  // missing/invalid error column refits unweighted with a surfaced note.
  const weight = a.weightingFor(localXy.yKey);
  // Validated over the KEPT rows only: a gap row's sigma leaves with it.
  const keep = pairs.keep.map((index) => localXy.analysisRows?.[index] ?? index);
  const { dy, issue, note } = dyForFit(ds, localXy.yKey, weight, keep);
  const finiteDy = dy ? keep.map((index) => dy[index]!) : null;
  a.setWeightNote(issue ?? note ?? null);
  // #30: the user's starting values / bounds / fixed flags. An UNTOUCHED table
  // is the registry default, so it is neither sent nor recorded; in an EDITED
  // table the starts the user did not choose come from the data (fitStarts.ts).
  const parsed = await parseFitStarts(a.paramRows, model, modelName, pairs.x, pairs.y, source, rows);
  if (parsed.error) throw new FitRefusal(parsed.error);
  const tooFew = fitRangeRefusal(p.runSelection, n, { points: pairs.x.length, free: (model?.paramNames.length ?? parsed.p0.length) - parsed.fixed.filter(Boolean).length - (parsed.constraints?.filter(Boolean).length ?? 0) });
  if (tooFew) throw new FitRefusal(tooFew);
  const custom = !rowsAreDefault(a.paramRows, model);
  // A small-angle model on data with a bound X uncertainty is smeared by it (lib/fitResolution).
  const resolution = fitResolution(ds, model?.category, keep);
  const r = await displayFit(fitModel, {
    model: modelName,
    x: pairs.x,
    y: pairs.y,
    ...(resolution ?? {}),
    ...(finiteDy ? weightRequestFields(weight, finiteDy) : {}),
    ...(custom
      ? {
          p0: parsed.p0,
          lower: parsed.lower,
          upper: parsed.upper,
          // Sent whenever something is tied: omitted, the server would apply the model's own holds.
          ...(holdsChosen(parsed.fixed, model?.hold) || parsed.constraints ? { fixed: parsed.fixed } : {}),
          ...(parsed.constraints ? { constraints: parsed.constraints } : {}),
        }
      : {}),
  }, modelName, rows, source, finiteDy ? weight : undefined);
  // A fit request can outlive an edit/reimport. Never attach its result or row
  // tokens to the replacement worksheet object it did not fit.
  if (useApp.getState().datasets.find((dataset) => dataset.id === ds.id) !== ds) {
    throw new FitRefusal("worksheet changed while fitting; run the fit again");
  }
  const labelOf = (k: number) => ds.data.labels[k];
  const boundKey = a.boundErrKey?.(localXy.yKey);
  // A bound uncertainty the fit did not use is either a choice (it ran with None) or unusable (zeros, blanks): only the first
  // can be switched on again, so the summary names the reason for the second instead of offering a refit that changes nothing.
  const boundIssue = !finiteDy && boundKey != null
    ? (issue ?? dyForFit(ds, localXy.yKey, { mode: "yerr", errKey: boundKey }, keep).issue ?? null)
    : null;
  const weightSummary = summarizeWeight(finiteDy ? weight : null, boundKey != null ? labelOf(boundKey) ?? null : null, labelOf, boundIssue);
  const done: Fitted = {
    result: r,
    fitData: {
      ...(weightSummary ? { weightSummary } : {}),
      x: pairs.x, y: pairs.y, xKey: fitXKey, yKey: localXy.yKey, ...fittedWeighting(weight.mode, finiteDy),
      weightMode: finiteDy ? weight.mode : "none", scaleErrors: weight.scaleErrors !== false,
      ...(smearingSentence(r.smearing, r.smearedBy) ? { resolutionNote: smearingSentence(r.smearing, r.smearedBy)! } : {}),
      ...(custom && parsed.fixed.some(Boolean) ? { fixed: parsed.fixed } : {}),
    },
    datasetId: ds.id,
    model: modelName,
    xKey: fitXKey,
    yKey: localXy.yKey,
  };
  a.onFitted(done);
  // Durable fit spec (audit P1 #3): records the plotted channels + the
  // weighting ACTUALLY used (unweighted if dy couldn't resolve) so the recalc
  // graph (#1) reproduces the original fit, not time/values[0].
  const effWeight: FitWeighting = finiteDy ? weight : { mode: "none" };
  // #30: record WHICH corrections the source carried, so a reproduction cannot
  // silently run on differently-preprocessed data.
  const spec = fitSpecFrom(
    modelName,
    fitXKey,
    {
      ...localXy,
      x: pairs.x,
      y: pairs.y,
      sourceRows: localXy.sourceRows ? pairs.keep.map((index) => localXy.sourceRows![index]) : undefined,
    },
    r,
    effWeight,
    activeCorrectionNames(ds.corrections),
    custom
      ? { p0: parsed.p0, lower: boundsForWire(parsed.lower), upper: boundsForWire(parsed.upper), fixed: parsed.fixed, ...(parsed.constraints ? { constraints: parsed.constraints } : {}) }
      : undefined,
  );
  // All-free flags too when the model holds by default (fitSpecFrom keeps only a held set).
  if (custom && holdsChosen(parsed.fixed, model?.hold)) spec.fixed = parsed.fixed;
  // Same recipe into the typed step (#6) so a template/pipeline batch replays
  // THESE channels + weighting, and the pipeline view can edit the model
  // without losing the provenance.
  const chosen = fitRangeRecord(p.runSelection);
  if (chosen) spec.fitRange = chosen;
  const bound = bindFitRowIdentity(ds, spec);
  const autoStarts = custom ? autoStartRows(a.paramRows, model) : [];
  // A start the user did not type is recorded as automatic in the step AND in the saved fit, so a Recalculate of the
  // saved result guesses again on its data, as a pipeline replay does (lib/fitAutoStart.ts).
  const saved = autoStarts.length ? { ...bound.spec, autoStart: autoStarts } : bound.spec;
  useApp.getState().recordMacro(`Fit ${modelName}`, `qz.fit("${modelName}")`, {
    kind: "fit",
    params: fitStepParams(modelName, saved),
  });
  // One undo step per fit: without it Ctrl+Z after a fit stepped past the fit to the
  // previous edit (an import, a sort) and the fit only went with that.
  useApp.getState().recordHistory(`fit ${modelName} to ${ds.name}`);
  useApp.getState().setFitSpec(ds.id, saved, bound.rowIdentities);
  recordRecentModel(modelName); // the picker's Recent group: models a fit RAN with (lib/fitModelPicker)
  publishFitAnalysisResult(ds.id);
  // Say so: the status line otherwise kept its previous message (after a
  // template, "press Fit to run it" — with the fit already done).
  useApp.getState().setStatus(...fittedStatus(modelName, ds.name, await statusResult(r, pairs.y), { linear: isLinearFamily(model?.category), peak: isSinglePeakModel(model?.category), weights: done.fitData?.weights, names: model?.paramNames, yspan: dataSpan(pairs.y), baseline: baselineVariantOf(modelName, a.modelNames ?? []), offset: offsetShare(pairs.y), weighting: weightSummary })); // warn when poor (UX8-D)
  watchFitHistory(); // an Undo of this fit drops the panel's result with the curve, a Redo brings both back
  retainFitted(done, useApp.getState().datasets.find((d) => d.id === ds.id) ?? null);
  // yFit aligns to the pruned analysis x; expanded back to the full row count
  // (null at dropped rows) it stays in register with the full-length plot x,
  // whether excluded rows are hidden or greyed.
  const column = fitOverlayColumn(r, pairs, kept, n);
  if (column) {
    const plain: FitOverlay = { datasetId: ds.id, binding: { yKey: localXy.yKey, xKey: fitXKey }, ...column, curveFit: true, ...(fitOverlayName(modelName) ? { name: fitOverlayName(modelName) } : {}) };
    // The model again on a dense grid, drawn in place of the polyline through the rows (lib/fitDense.ts).
    // A smeared curve is only known at the data's Q: the dense grid would draw the unsmeared model, so it keeps the rows.
    const overlay = resolution ? plain : await withDenseModel(plain, fullPlottedX(ds.data, fitXKey), { model: modelName, params: (r.params as number[] | undefined) ?? [] });
    rememberCurveFitOverlay(overlay);
    useApp.getState().setFitOverlay(overlay);
    retainFitted(done, useApp.getState().datasets.find((d) => d.id === ds.id) ?? null, overlay);
  }
  return done;
}
