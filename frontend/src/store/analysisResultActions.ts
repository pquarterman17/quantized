// Lazy lifecycle actions for durable analysis results. Keep static importers
// off the eager graph enforced by architecture.test.ts's DRAGGED_OUT list.

import "./moreActionsReady";
import { isFitResultForDataset } from "../lib/fitAnalysisResult";
import { isCurveFitOverlay } from "./curveFitOverlay";
import { retainedFit } from "./curveFitSession";
import { rememberDroppedCurve } from "./droppedCurves";
import { announceDeleted } from "./deleteNotice";
import { signalAnalysisResult, type AnalysisResult } from "../lib/analysisResult";
import { analysisFitTableCsv } from "../lib/analysisFitTable";
import { analysisPeakTableCsv } from "../lib/analysisPeakTable";
import { fitModel } from "../lib/api";
import { listFitModels } from "../lib/api/curvefit";
import { dropGapRows } from "../lib/api/finitePairs";
import { analysisResultTableCsv } from "../lib/analysisResultTable";
import { csvBlob } from "../lib/csvCell";
import { saveBlob } from "../lib/download";
import { stemFromName } from "../lib/exportActive";
import { boundsFromWire } from "../lib/fitBoundsWire";
import { fitOverlayValues, stampRecompute, withReadProvenance } from "../lib/fitRecompute";
import { announceFitRecomputed } from "../lib/fitRecomputeEvents";
import { fitDataForSpec } from "../lib/fitselection";
import { statsVersionField } from "../lib/fitStatsVersion";
import { weightRequestFields } from "../lib/fitweights";
import type { CalcResult, Dataset } from "../lib/types";
import { recomputeDerivedSheet } from "./derivedWorksheets";
import type { FigureSpec } from "../lib/api/figures";
import { openResultPlot, specCarriesFit } from "./analysisResultPlotOpen";
import { overlaysNotCarriedReason } from "../lib/overlaySpecShape";
import type { PreparedAnalysisResultPlot } from "./analysisResultPlotResolve";
import { nextAnalysisResultId, nextDatasetId } from "./idSeq";
import { commitDerivedRecompute } from "./recalcDatasets";
import { publishFitAnalysisResult } from "./publishFitAnalysisResult";
import { useApp } from "./useApp";
import { byteSize } from "./trash";
import { referencedRecordState } from "../lib/resultInputsRecord";

export { resolveAnalysisResultPlot } from "./analysisResultPlotResolve";
export { resultFitFigureOverlays } from "./analysisResultPlotOpen";
export type { PreparedAnalysisResultPlot } from "./analysisResultPlotResolve";
export { copyAnalysisInlineTables, exportAnalysisInlineTables, sendAnalysisInlineTableToReport } from "./analysisResultInlineTableActions";

export function registerAnalysisResult(result: AnalysisResult, open = true): void {
  const current = useApp.getState().analysisResults;
  if (current.some((item) => item.id === result.id)) return;
  useApp.setState({ analysisResults: [...current, result], ...(open ? { openAnalysisResultId: result.id } : {}) });
}

/** The ONE result id for a linked signal output: one result per output, and a
 *  legacy file's migration (lib/analysisResult.ts) mints the same id. */
export const signalResultId = (outputId: string): string => `analysis-${outputId}`;

/** Register the durable result for a signal output `runTransform` just
 *  created — interactive and Pipeline/macro replay alike. Not a separate
 *  history entry: the output's own `addDataset` snapshot precedes it, so one
 *  undo removes both. */
export function registerSignalResult(sourceId: string, outputId: string): void {
  const { datasets } = useApp.getState();
  const source = datasets.find((dataset) => dataset.id === sourceId);
  const output = datasets.find((dataset) => dataset.id === outputId);
  const secondaryId = output?.analysisRecipe?.kind === "spectral"
    ? output.analysisRecipe.secondarySource?.datasetId
    : undefined;
  const secondary = secondaryId ? datasets.find((dataset) => dataset.id === secondaryId) : undefined;
  const result = source && output ? signalAnalysisResult(signalResultId(outputId), source, output, undefined, secondary) : null;
  if (result) registerAnalysisResult(result, false);
}

export function renameAnalysisResult(id: string, name: string): void {
  const next = name.trim();
  const current = useApp.getState().analysisResults.find((result) => result.id === id);
  if (!current || !next || current.name === next) return;
  useApp.getState().recordHistory("rename analysis result");
  useApp.setState((state) => ({
    analysisResults: state.analysisResults.map((result) => result.id === id ? { ...result, name: next } : result),
  }));
}

export function updateAnalysisResultNotes(id: string, notes: string): void {
  const current = useApp.getState().analysisResults.find((result) => result.id === id);
  const next = notes.trim() ? notes : undefined;
  if (!current || current.notes === next) return;
  useApp.getState().recordHistory("edit analysis result notes");
  useApp.setState((state) => ({
    analysisResults: state.analysisResults.map((result) => result.id === id ? { ...result, notes: next } : result),
  }));
}

/** `announce`: the caller shows no notice of its own (the Library delete path does). */
export function removeAnalysisResult(id: string, announce?: boolean): void {
  const gone = useApp.getState().analysisResults.find((result) => result.id === id);
  if (!gone) return;
  useApp.getState().recordHistory("delete analysis result");
  // The curve drawn for this result goes with it (the worksheet's saved fit stays).
  const { analysisResults, fitOverlay } = useApp.getState();
  const curveOf = fitOverlay && (fitOverlay.curveFit || isCurveFitOverlay(fitOverlay)) ? fitOverlay.datasetId : null;
  const dropCurve = curveOf !== null && isFitResultForDataset(gone, curveOf)
    && !analysisResults.some((result) => result.id !== id && isFitResultForDataset(result, curveOf));
  if (dropCurve) rememberDroppedCurve(gone, fitOverlay!); // Undo draws it again
  // ...and the curve Curve Fit kept for a dataset switch stays off too, shown now or not.
  const kept = retainedFit(gone.settingsRef?.datasetId ?? gone.sources[0]?.datasetId ?? "");
  if (kept && isFitResultForDataset(gone, kept.fitted.datasetId)) {
    kept.resultDeleted = true;
    if (dropCurve && isCurveFitOverlay(fitOverlay)) kept.overlay = fitOverlay; // with its band, for Undo
  }
  useApp.getState().sendEntriesToTrash([{ kind: "analysisResult", at: Date.now(), bytes: byteSize(gone), result: gone }]);
  useApp.setState((state) => ({
    ...(dropCurve ? { fitOverlay: null } : {}),
    analysisResults: state.analysisResults.filter((result) => result.id !== id),
    openAnalysisResultId: state.openAnalysisResultId === id ? null : state.openAnalysisResultId,
    librarySelection: state.librarySelection?.kind === "analysis-result" && state.librarySelection.id === id
      ? null
      : state.librarySelection,
  }));
  if (announce) announceDeleted(useApp.getState().history, "analysis result");
}

/** Duplicate a snapshot result directly, or a single-output result together
 * with its linked worksheet, as one undoable edit. A second linked catalog
 * record must never point at the same output: freshness and recalculation are
 * output-level facts, so sharing one would let the records disagree. */
export async function duplicateAnalysisResult(id: string, now = new Date().toISOString()): Promise<string | null> {
  // A second click while the output worksheet is still loading must not add a
  // second copy (acceptance row 11); the workspace's busy state is per panel,
  // this guard covers every caller (Library menu included).
  if (duplicating.has(id)) {
    useApp.getState().setStatus("already duplicating this result; nothing was added", "danger");
    return null;
  }
  duplicating.add(id);
  try {
    return await duplicateOnce(id, now);
  } finally {
    duplicating.delete(id);
  }
}

const duplicating = new Set<string>();

async function duplicateOnce(id: string, now: string): Promise<string | null> {
  const initial = useApp.getState();
  const current = initial.analysisResults.find((result) => result.id === id);
  if (current?.outputs.length === 0 && current.tables?.length) {
    const copyId = nextAnalysisResultId();
    const copy = { ...structuredClone(current), id: copyId, name: `${current.name} copy`, createdAt: now };
    initial.recordHistory("duplicate analysis result");
    useApp.setState((state) => ({
      analysisResults: [...state.analysisResults, copy], openAnalysisResultId: copyId,
      status: `duplicated result ${current.name}`,
    }));
    return copyId;
  }
  const outputRef = current?.outputs.length === 1 ? current.outputs[0] : null;
  if (!current || !outputRef) {
    initial.setStatus(`can't duplicate ${current?.name ?? "result"}: one output worksheet is required`, "danger");
    return null;
  }
  try {
    await initial.resolveDataset(outputRef.datasetId);
  } catch (error) {
    useApp.getState().setStatus(`can't duplicate ${current.name}: ${error instanceof Error ? error.message : "worksheet loading failed"}`, "danger");
    return null;
  }
  const state = useApp.getState();
  const liveResult = state.analysisResults.find((result) => result.id === id);
  const liveOutputRef = liveResult?.outputs.length === 1 ? liveResult.outputs[0] : null;
  const output = liveOutputRef?.datasetId === outputRef.datasetId
    ? state.datasets.find((dataset) => dataset.id === outputRef.datasetId)
    : null;
  if (!liveResult || !output) {
    state.setStatus("can't duplicate analysis result: its output changed while loading", "danger");
    return null;
  }
  const outputCopyId = nextDatasetId();
  const outputCopy: Dataset = { ...structuredClone(output), id: outputCopyId, name: `${output.name} (copy)` };
  const copyId = liveResult.producer.id === "signal-processing"
    ? signalResultId(outputCopyId)
    : nextAnalysisResultId();
  const remapOutput = (datasetId: string): string => datasetId === output.id ? outputCopyId : datasetId;
  const copy: AnalysisResult = {
    ...structuredClone(liveResult),
    id: copyId,
    name: `${liveResult.name} copy`,
    outputs: liveResult.outputs.map((ref) => ({ ...ref, datasetId: remapOutput(ref.datasetId) })),
    ...(liveResult.selection ? { selection: { ...structuredClone(liveResult.selection), datasetId: remapOutput(liveResult.selection.datasetId) } } : {}),
    ...(liveResult.settingsRef ? { settingsRef: { ...liveResult.settingsRef, datasetId: remapOutput(liveResult.settingsRef.datasetId) } } : {}),
    ...(liveResult.tableRefs ? { tableRefs: liveResult.tableRefs.map((ref) => ({ ...ref, datasetId: remapOutput(ref.datasetId) })) } : {}),
    ...(liveResult.plotBindings ? { plotBindings: liveResult.plotBindings.map((binding) => ({ ...binding, datasetId: remapOutput(binding.datasetId), channels: [...binding.channels] })) } : {}),
    createdAt: now,
  };
  state.recordHistory("duplicate analysis result");
  useApp.setState((latest) => {
    const outputIndex = latest.datasets.findIndex((dataset) => dataset.id === output.id);
    const datasets = [...latest.datasets];
    datasets.splice(outputIndex < 0 ? datasets.length : outputIndex + 1, 0, outputCopy);
    return {
      datasets,
      analysisResults: [...latest.analysisResults, copy],
      openAnalysisResultId: copyId,
      staleDatasets: latest.staleDatasets.includes(output.id)
        ? [...latest.staleDatasets, outputCopyId]
        : latest.staleDatasets,
      status: `duplicated result ${liveResult.name}`,
    };
  });
  return copyId;
}

/** Freeze a single linked output into an ordinary independent worksheet. */
export function freezeAnalysisResult(id: string): string | null {
  const state = useApp.getState();
  const result = state.analysisResults.find((item) => item.id === id);
  const outputId = result?.outputs.length === 1 ? result.outputs[0].datasetId : null;
  const output = outputId ? state.datasets.find((dataset) => dataset.id === outputId) : null;
  if (!result || !output?.derivedFrom) {
    state.setStatus(`can't freeze ${result?.name ?? "result"}: one linked output worksheet is required`, "danger");
    return null;
  }
  // Passive: a Freeze never retargets the active dataset or focus (only Open as worksheet navigates).
  const frozenId = state.freezeCopy(output.id, { activate: false });
  if (frozenId) useApp.getState().setStatus(`froze ${result.name} as independent data`);
  return frozenId;
}

/** Open a result's plot (and its fit, only where it was computed). The gate
 * and its I4 rules live in store/analysisResultPlotOpen.ts. */
export function prepareAnalysisResultPlot(id: string, bindingIndex: number): Promise<PreparedAnalysisResultPlot | null> {
  return openResultPlot(id, bindingIndex, "open");
}

/** Use the same gate as Open plot, then hand the live store to the existing
 * report command. A fitted plot is never sent without its fit: a fit the gate
 * refuses stops the send before anything changes; once the plot is open (a
 * dataset switch can change its modes and focus), a polar or stat view -- the
 * two the Stage export itself routes on the LIVE modes, never an XY figure --
 * is refused before the dialog asks anything (the opened plot stays); and the
 * built figure (from the spec's own view: grouped, faceted and encoded views
 * are caught there) must carry THIS fit -- the overlay object the gate drew --
 * or the send fails. */
export async function sendAnalysisResultPlotToReport(id: string, bindingIndex: number): Promise<boolean> {
  const opened = await openResultPlot(id, bindingIndex, "report");
  if (!opened) return false;
  const { fit, dataset } = opened;
  const st = useApp.getState();
  if (fit && (st.polarMode || st.statMode)) {
    st.setStatus("can't send fitted plot: a polar or stat view's figure cannot carry the fit; show it as a plain plot first", "danger");
    return false;
  }
  const requirement = fit
    ? (spec: FigureSpec | null, built: Dataset) => {
        const now = useApp.getState();
        if (built.id !== dataset.id || now.fitOverlay !== fit) return "the graph changed while sending; send it again";
        if (!spec) return "a stat figure cannot carry the fit";
        return specCarriesFit(spec, built) ? null : overlaysNotCarriedReason();
      }
    : undefined;
  try {
    // True only when a figure block was really added (not cancelled, refused or a duplicate click).
    return await import("../commands/plotCommands").then((module) => module.sendFigureToReport(useApp.getState, requirement));
  } catch (error) {
    useApp.getState().setStatus(`can't add result figure to report: ${error instanceof Error ? error.message : "report tools failed to load"}`, "danger");
    return false;
  }
}

/** Export a recorded table through the same safe browser-download primitives
 * as the focused analysis workshops. */
export async function exportAnalysisResultTable(id: string, datasetId: string): Promise<boolean> {
  const initial = useApp.getState();
  const result = initial.analysisResults.find((item) => item.id === id);
  const ownsTable = result?.tableRefs?.some((table) => table.datasetId === datasetId)
    || result?.outputs.some((output) => output.datasetId === datasetId);
  if (!result || !ownsTable) return false;
  try {
    await initial.resolveDataset(datasetId);
  } catch (error) {
    useApp.getState().setStatus(`can't export ${result.name}: ${error instanceof Error ? error.message : "worksheet loading failed"}`, "danger");
    return false;
  }
  const state = useApp.getState();
  const current = state.analysisResults.find((item) => item.id === id);
  const stillOwned = current?.tableRefs?.some((table) => table.datasetId === datasetId)
    || current?.outputs.some((output) => output.datasetId === datasetId);
  if (!current || !stillOwned) {
    state.setStatus("can't export result table: its result changed while loading", "danger");
    return false;
  }
  const dataset = state.datasets.find((item) => item.id === datasetId);
  if (!dataset) {
    state.setStatus(`can't export ${current.name}: its table worksheet is missing`, "danger");
    return false;
  }
  const filename = stemFromName(`${current.name}-${dataset.name}`).replace(/[<>:"/\\|?*\u0000-\u001f]/g, "_").replace(/[. ]+$/, "") || "analysis-result";
  saveBlob(csvBlob(analysisResultTableCsv(dataset)), `${filename}.csv`);
  state.setStatus(`exported result table ${dataset.name}`);
  return true;
}

/** Export a source-only Peak Analysis result from its live peak-table
 * authority. The envelope owns no copied numbers. */
export function exportAnalysisPeakTable(id: string): boolean {
  const state = useApp.getState();
  const result = state.analysisResults.find((item) => item.id === id);
  const sourceId = result?.settingsRef?.field === "peakTable" ? result.settingsRef.datasetId : null;
  const dataset = sourceId ? state.datasets.find((item) => item.id === sourceId) : null;
  if (!result || !dataset?.peakTable || referencedRecordState(result, state.datasets) === "changed") {
    state.setStatus(`can't export ${result?.name ?? "peak result"}: its fitted peak table is missing or not the one it recorded`, "danger");
    return false;
  }
  const filename = stemFromName(`${result.name}-peaks`).replace(/[<>:"/\\|?*\u0000-\u001f]/g, "_").replace(/[. ]+$/, "") || "peak-analysis";
  saveBlob(csvBlob(analysisPeakTableCsv(dataset.peakTable)), `${filename}.csv`);
  state.setStatus(`exported ${dataset.peakTable.peaks.length} fitted peaks`);
  return true;
}

/** Export the compact parameter table from the live Dataset.fitSpec authority. */
export async function exportAnalysisFitTable(id: string): Promise<boolean> {
  const state = useApp.getState();
  const result = state.analysisResults.find((item) => item.id === id);
  const sourceId = result?.settingsRef?.field === "fitSpec" ? result.settingsRef.datasetId : null;
  const dataset = sourceId ? state.datasets.find((item) => item.id === sourceId) : null;
  const spec = dataset?.fitSpec;
  if (!result || !dataset || !spec || referencedRecordState(result, state.datasets) === "changed") {
    state.setStatus(`can't export ${result?.name ?? "fit result"}: its saved fit is missing or not the one it recorded`, "danger");
    return false;
  }
  let names: string[] = [];
  try {
    names = (await listFitModels()).models.find((model) => model.name === spec.model)?.paramNames ?? [];
  } catch {
    // Offline export remains useful with stable p1..pN fallback names.
  }
  const current = useApp.getState();
  const liveResult = current.analysisResults.find((item) => item.id === id);
  const liveDataset = current.datasets.find((item) => item.id === sourceId);
  if (liveResult?.settingsRef?.field !== "fitSpec" || liveDataset?.fitSpec !== spec) {
    current.setStatus("can't export fit parameters: the fit changed while model metadata was loading", "danger");
    return false;
  }
  const filename = stemFromName(`${result.name}-parameters`).replace(/[<>:"/\\|?*\u0000-\u001f]/g, "_").replace(/[. ]+$/, "") || "curve-fit";
  saveBlob(csvBlob(analysisFitTableCsv(spec, names)), `${filename}.csv`);
  current.setStatus(`exported ${spec.params?.length ?? 0} fitted parameters`);
  return true;
}

const recalculatingOutputs = new Set<string>();
const recalculatingFits = new Set<string>();

/** Re-run one durable curve-fit result from its recorded recipe. This updates
 * the Dataset.fitSpec authority in place; it does not rewrite source data or
 * silently recalculate unrelated stale work. */
export async function recalculateFitAnalysisResult(
  id: string,
  /** The explicit "Update statistics" action: recompute a legacy result
   *  with the CURRENT definitions (lib/fitStatsVersion.ts). Without it a
   *  legacy result keeps the definitions it was saved under. */
  opts: {
    updateStatistics?: boolean;
    /** Called once the recalculated fit is committed, with the data it was fitted on (the worksheet export's "Update report" builds the report from it). */
    onFitted?: (done: { fitted: CalcResult; x: number[]; y: number[]; dy: number[] | undefined }) => void;
  } = {},
): Promise<boolean> {
  const initial = useApp.getState();
  const result = initial.analysisResults.find((item) => item.id === id);
  const sourceId = result?.settingsRef?.field === "fitSpec" ? result.settingsRef.datasetId : null;
  if (!result || !sourceId) return false;
  if (recalculatingFits.has(sourceId)) {
    initial.setStatus(`${result.name} is already recalculating`);
    return false;
  }
  recalculatingFits.add(sourceId);
  try {
    await initial.resolveDataset(sourceId);
    const state = useApp.getState();
    const liveResult = state.analysisResults.find((item) => item.id === id);
    const source = state.datasets.find((dataset) => dataset.id === sourceId);
    const spec = source?.fitSpec;
    if (liveResult?.settingsRef?.field !== "fitSpec" || liveResult.settingsRef.datasetId !== sourceId || !source || !spec) {
      state.setStatus(`can't recalculate ${result.name}: its source or saved fit is missing`, "danger");
      return false;
    }
    if (spec.xKey === undefined || spec.yKey === undefined) {
      throw new Error("the legacy fit does not record exact X/Y channels; use Edit / Re-fit first");
    }
    const { fitReplayRefusal } = await import("../lib/fitReplayRefusal"); // the subset's refusal reasons load with the replay
    const selection = fitDataForSpec(source, spec, state.xKey, state.yKeys, state.seriesOrder);
    if (!selection) throw new Error(fitReplayRefusal(source, spec) ?? "the saved fit's channels are unavailable");
    const pairs = dropGapRows(selection.x, selection.y);
    if (!pairs.x.length) throw new Error("no finite X/Y pairs are available to fit");
    const tooFew = fitReplayRefusal(source, spec, pairs.x.length);
    if (tooFew) throw new Error(tooFew);
    const dy = selection.dy ? pairs.keep.map((index) => selection.dy![index]!) : undefined;
    // A start the data chose is chosen again on the data as it is now (lib/fitAutoStart.ts); a typed one stays as typed.
    const starts = spec.p0 && spec.autoStart?.length ? await (await import("../lib/fitAutoStart")).replayStarts(spec, pairs.x, pairs.y) : spec.p0;
    const { replayResolution } = await import("../lib/fitResolution"); // smeared again by the recorded column, or refused
    const smear = replayResolution(source, spec, pairs.keep.map((index) => selection.analysisRows?.[index] ?? index));
    const fitted = await fitModel({
      model: spec.model,
      x: pairs.x,
      y: pairs.y,
      ...smear,
      ...(dy ? weightRequestFields(spec.weight, dy) : {}),
      ...(starts ? { p0: starts } : {}),
      ...(spec.lower ? { lower: boundsFromWire(spec.lower, -1) } : {}),
      ...(spec.upper ? { upper: boundsFromWire(spec.upper, 1) } : {}),
      ...(spec.fixed ? { fixed: spec.fixed } : {}),
      ...(spec.constraints ? { constraints: spec.constraints } : {}),
      ...statsVersionField(spec, opts.updateStatistics === true),
    });
    if (!Array.isArray(fitted.params) ||
        !fitted.params.every((value) => typeof value === "number" && Number.isFinite(value))) {
      throw new Error("the fitter did not return finite parameter values");
    }
    const current = useApp.getState();
    const currentResult = current.analysisResults.find((item) => item.id === id);
    const currentSource = current.datasets.find((dataset) => dataset.id === sourceId);
    if (currentResult?.settingsRef?.field !== "fitSpec" || currentResult.settingsRef.datasetId !== sourceId ||
        currentSource !== source) {
      current.setStatus(`can't apply recalculation: ${result.name} changed while fitting`, "danger");
      return false;
    }
    const overlayWasVisible = current.fitOverlay?.datasetId === sourceId;
    const nextOverlay = overlayWasVisible ? fitOverlayValues(source, pairs, fitted.yFit, selection.sourceRows) : null;
    current.recordHistory(`recalculate ${result.name}`);
    const read = { yKey: selection.yKey, xKey: selection.xKey };
    // Records the X this re-fit actually read, never a fallback guess (I3, `withReadProvenance`).
    current.setFitSpec(sourceId, stampRecompute(withReadProvenance(starts ? { ...spec, p0: starts } : spec, read), fitted)); // p0: the starts this fit used
    if (overlayWasVisible) useApp.setState({
      // A Curve Fit curve stays one (its dashed look, lib/fitOverlayStyle.ts); another tool's stays plain.
      fitOverlay: nextOverlay
        ? { datasetId: sourceId, binding: read, y: nextOverlay, ...(current.fitOverlay?.curveFit ? { curveFit: true as const } : {}) }
        : null,
    });
    publishFitAnalysisResult(sourceId);
    announceFitRecomputed({
      datasetId: sourceId, previousSpec: spec, result: fitted, x: pairs.x, y: pairs.y, dy: dy ?? null,
      curve: fitOverlayValues(source, pairs, fitted.yFit, selection.sourceRows), binding: read,
    });
    useApp.getState().setStatus(opts.updateStatistics
      ? `updated ${result.name} to the current statistics definitions`
      : `recalculated ${result.name}`);
    opts.onFitted?.({ fitted, x: pairs.x, y: pairs.y, dy });
    return true;
  } catch (error) {
    useApp.getState().setStatus(`couldn't recalculate ${result.name}: ${error instanceof Error ? error.message : "unknown error"}`, "danger");
    return false;
  } finally {
    recalculatingFits.delete(sourceId);
  }
}

/** Recompute THIS result's linked output only — never the project-wide
 *  `recalcNow()`, which would also settle stale datasets and fits the user
 *  kept stale on purpose in manual mode. One undo entry; a second request
 *  while this one runs is reported, not silently dropped. */
export async function recalculateAnalysisResult(id: string): Promise<boolean> {
  const state = useApp.getState();
  const result = state.analysisResults.find((item) => item.id === id);
  if (!result) return false;
  const output = state.datasets.find((dataset) => dataset.id === result.outputs[0]?.datasetId);
  const sourceId = result.sources[0]?.datasetId;
  if (output && !output.derivedFrom && sourceId && state.datasets.some((dataset) => dataset.id === sourceId)) {
    // A committed analysis output (lib/committedOutputGraph.ts): nothing to replay.
    state.setStatus(`can't recalculate ${result.name}: it was computed once by ${result.producer.label}; run ${result.producer.label} again to replace it`, "danger");
    return false;
  }
  if (!output?.derivedFrom || !sourceId || !state.datasets.some((dataset) => dataset.id === sourceId)) {
    state.setStatus(`can't recalculate ${result.name}: its source or output worksheet is missing`, "danger");
    return false;
  }
  if (recalculatingOutputs.has(output.id)) {
    state.setStatus(`${result.name}'s output is already recalculating`);
    return false;
  }
  recalculatingOutputs.add(output.id);
  try {
    const { sheet, shift } = await recomputeDerivedSheet(useApp.getState, output);
    useApp.getState().recordHistory(`recalculate ${result.name}`);
    const before = useApp.getState().status;
    commitDerivedRecompute(useApp.setState, useApp.getState, output, sheet, shift);
    // A row-count guard notice from the commit outranks the success line.
    const status = useApp.getState().status === before ? `recalculated ${result.name}` : useApp.getState().status;
    useApp.setState((s) => ({
      analysisResults: s.analysisResults.map((item) => item.outputs.some((ref) => ref.datasetId === output.id)
        ? { ...item, updatedAt: new Date().toISOString() }
        : item),
      status,
    }));
    return true;
  } catch (error) {
    useApp.getState().setStatus(`couldn't recalculate ${result.name}: ${error instanceof Error ? error.message : "unknown error"}`, "danger");
    return false;
  } finally {
    recalculatingOutputs.delete(output.id);
  }
}
