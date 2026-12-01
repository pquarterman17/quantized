// Commit one analysis output worksheet + its Library result (lane RL, the
// shared result lifecycle). The one store entry point a tool's
// "Add … as dataset" goes through:
//
// - ONE UNDO STEP: the worksheet and its AnalysisResult land together under the
//   tool's label (asOneEditStep folds addDataset's own entry), so Ctrl+Z
//   removes both and Redo restores both.
// - IDEMPOTENT: a repeat commit of the same computation (same source data,
//   settings and result; lib/committedOutput.ts's key) creates nothing; it
//   shows the existing output instead. After Undo, or once the source changed
//   (the output is stale), a commit creates a new output again.
// - FAIL CLOSED: a missing or still-loading source, or a source whose analysis
//   view changed since the tool computed, refuses with a reason and writes
//   nothing.
// - STALE ON INPUT CHANGE: the envelope lists the output, so the recalc graph
//   (lib/committedOutputGraph.ts) marks it stale per the project's recalc mode.

import type { AnalysisResultProducer } from "../lib/analysisResult";
import { analysisDataFingerprint } from "../lib/analysisResultFreshness";
import { committedOutputKey, committedOutputResult, findCommittedResultId, type CommitSettings } from "../lib/committedOutput";
import { stampInputRowRanges } from "../lib/inputRowRange";
import type { InputXSpec, XWindow } from "../lib/resultInputsRecord";
import type { Dataset, DataStruct } from "../lib/types";
import { nextAnalysisResultId, nextDatasetId } from "./idSeq";
import { withXRange } from "../lib/savedXRange";
import { liveOutputRanges, liveOutputXRange, outputSaveRanges, outputSaveXRange, sourceRowRanges } from "./savedRowRange";
import { reopenRecord, replaceCommittedOutput } from "./analysisOutputReplace";
import { addWorksheetQuietly } from "./addWorksheetQuietly";
import { asOneEditStep } from "./undoStep";
import { useApp } from "./useApp";

export interface AnalysisOutputCommit {
  producer: AnalysisResultProducer;
  sourceId: string;
  /** `analysisDataFingerprint(source)` as of the computation being committed. */
  computedOn: string;
  /** Further source worksheets of a multi-source output (a batch trend), each
   *  with its analysis-view fingerprint as computed. Part of the commit key;
   *  every one must still match (fail closed) and is listed in the envelope, so
   *  a change to ANY source marks the output stale. */
  alsoFrom?: readonly { id: string; computedOn: string }[];
  /** Inputs plus the result digest the output encodes (small: no arrays of data). */
  settings: CommitSettings;
  /** Built only when a new output is actually written. */
  output: (source: Dataset) => { name: string; data: DataStruct; errorRoles?: Dataset["errorRoles"]; derivedFrom?: Dataset["derivedFrom"];
    /** Further fields of a NEW output worksheet (its book / folder, column designations):
     *  a transform's `datasetPatch`. A replace keeps the old output's own. */
    patch?: Partial<Dataset> };
  /** Runs inside the one undo step, just before the worksheet is added (only
   *  when a NEW output is written): a tool that opens its output in a window of
   *  its own creates that window here, so Undo removes it with the output. */
  beforeWrite?: () => void;
  /** Add the output to the Library WITHOUT activating it or touching the plot /
   *  selection (addWorksheetQuietly), and do not jump to an existing one: for a
   *  batch that writes several outputs while the user keeps working on the batch. */
  quiet?: boolean;
  /** Land the output in the FOCUSED window (see `addDataset`'s `intoFocused`). */
  intoFocused?: boolean;
  /** Status line on success. */
  status?: string;
  /** Unkeyed tool state "Open in <tool>" restores beside the settings (start
   *  values a fit began from, say): recorded, never part of the key. */
  reopenExtra?: CommitSettings;
  /** Lane RO: the committed result (opened in its tool) whose output this
   *  commit REPLACES in place, in one undo step (store/analysisOutputReplace.ts),
   *  instead of adding a new output. */
  replace?: string;
  /** The X column the computation read from its source(s): a channel index, null
   *  for the time axis. Omitted = unknown, so the recorded inputs carry NO X range
   *  (acceptance C9: the range is what the tool used, never a guess). Recorded only,
   *  never part of the commit key (a tool's own `settings` carry its X pick). */
  xKey?: InputXSpec;
  /** The inclusive X window the tool read (an optional X range): recorded with the inputs. */
  xWindow?: XWindow;
  /** The exact rows each source was computed on, in source order (`undefined` = its analysis view): a tool with a
   *  subset range (a signal op, Resample) records the subset it read, not the whole view. */
  views?: readonly (DataStruct | undefined)[];
  /** A signal column the tool needed finite (see RecordedInputsOptions.yChannel). */
  yChannel?: number;
}

export type AnalysisCommitOutcome =
  | { kind: "created" | "existing" | "replaced"; resultId: string; outputId: string }
  | { kind: "refused"; reason: string };

/** Why Replace is refused when another current result holds the same computation. */
function duplicateOfOtherReason(label: string, existingName: string): string {
  return `${label}: “${existingName}” already holds this exact computation, so replacing would leave two identical outputs. Delete it, or choose “Add as a new output” to go to it; nothing was changed.`;
}

export function commitKeyFor(request: Pick<AnalysisOutputCommit, "producer" | "sourceId" | "computedOn" | "settings" | "alsoFrom">): string {
  // Single-source keys stay byte-identical to the original contract, and so does an unranged one: a window
  // read from the row range (OG20) joins the key only when one is set, so a ranged and an unranged commit of
  // the same settings are two outputs, and the same ranged commit twice is still a duplicate.
  const ranges = liveOutputRanges(request.producer.id, [request.sourceId, ...(request.alsoFrom ?? []).map((extra) => extra.id)]);
  const ranged = ranges.some((range) => range !== null);
  const settings = request.alsoFrom?.length || ranged
    ? { ...request.settings, ...(request.alsoFrom?.length ? { alsoFrom: request.alsoFrom } : {}), ...(ranged ? { rowRanges: ranges } : {}) }
    : request.settings;
  // An X window (Time series, Fit model's columns) joins the key the same way, with its column when it has one.
  return committedOutputKey(request.producer.id, request.sourceId, request.computedOn, withXRange(settings, liveOutputXRange(request.producer.id, request.sourceId)));
}

export function commitAnalysisOutput(request: AnalysisOutputCommit): AnalysisCommitOutcome {
  const get = useApp.getState;
  const state = get();
  const refuse = (reason: string): AnalysisCommitOutcome => {
    state.setStatus(reason, "danger");
    return { kind: "refused", reason };
  };
  const source = state.datasets.find((dataset) => dataset.id === request.sourceId);
  if (!source) return refuse(`${request.producer.label}: the source worksheet no longer exists; nothing was added`);
  if (source.pending) return refuse(`${request.producer.label}: load the full source worksheet before adding its output`);
  if (analysisDataFingerprint(source) !== request.computedOn) {
    return refuse(`${request.producer.label}: the source changed after this result was computed; run it again before adding it`);
  }
  const extraSources: Dataset[] = [];
  for (const extra of request.alsoFrom ?? []) {
    const dataset = state.datasets.find((d) => d.id === extra.id);
    if (!dataset) return refuse(`${request.producer.label}: a source worksheet no longer exists; nothing was added`);
    if (dataset.pending) return refuse(`${request.producer.label}: load the full source worksheets before adding the output`);
    if (analysisDataFingerprint(dataset) !== extra.computedOn) {
      return refuse(`${request.producer.label}: “${dataset.name}” changed after this result was computed; run it again before adding it`);
    }
    extraSources.push(dataset);
  }
  // OG20: a tool that read a row range commits, and the output records the window (below).
  const sources = [source, ...extraSources];
  const saved = outputSaveRanges(request.producer.id, sources, `${request.producer.label}'s result`);
  if (saved.refusal) return refuse(saved.refusal);
  // An X window is recorded on the result (`parameters.xRange`), checked by the one predicate the snapshot save uses.
  const xSaved = outputSaveXRange(request.producer.id, source, `${request.producer.label}'s result`, saved.ranges[0] ?? null);
  if (xSaved.refusal) return refuse(xSaved.refusal);
  const inputRanges = sourceRowRanges(sources, saved.ranges);
  const key = commitKeyFor(request);
  const existingId = findCommittedResultId(state.analysisResults, state.datasets, state.staleDatasets, key);
  if (existingId) {
    const existing = state.analysisResults.find((result) => result.id === existingId)!;
    const outputId = existing.outputs[0]!.datasetId;
    const name = state.datasets.find((dataset) => dataset.id === outputId)?.name ?? outputId;
    if (request.replace && existingId !== request.replace) {
      // Replace was chosen, but ANOTHER current result already holds exactly
      // this computation (an earlier "Add as new"): replacing the target would
      // leave two identical outputs, and returning the other one would replace
      // nothing while looking like it had. Fail closed with the reason (lane RO2).
      return refuse(duplicateOfOtherReason(request.producer.label, name));
    }
    if (!request.quiet) state.setActive(outputId);
    get().setStatus(`this ${request.producer.label} output is already added as “${name}”; nothing was duplicated`);
    return { kind: "existing", resultId: existingId, outputId };
  }
  // KNOWN GAP: `replaceCommittedOutput` is not passed `xSaved.xRange`, so a replaced output would lose `parameters.xRange` (and read as
  // every point). Time series and Fit model's Save columns are therefore never replaced (store/outputToolReopen starts no session);
  // pass the window through before either becomes replaceable.
  if (request.replace) return replaceCommittedOutput(request, request.replace, source, extraSources, key, refuse, inputRanges);
  const built = request.output(source);
  const output: Dataset = {
    ...built.patch,
    id: nextDatasetId(), name: built.name, data: stampInputRowRanges(built.data, inputRanges),
    ...(built.errorRoles ? { errorRoles: built.errorRoles } : {}),
    ...(built.derivedFrom ? { derivedFrom: built.derivedFrom } : {}),
  };
  const result = committedOutputResult({
    id: nextAnalysisResultId(), producer: request.producer, source, extraSources, output, key, settings: request.settings,
    reopen: reopenRecord(request, output, output.name), xKey: request.xKey, ...(request.views ? { views: request.views } : {}), ...(request.xWindow ? { xWindow: request.xWindow } : {}), ...(request.yChannel !== undefined ? { yChannel: request.yChannel } : {}),
    ...(xSaved.xRange ? { recordedXRange: xSaved.xRange } : {}),
  });
  asOneEditStep(get, `add ${request.producer.label} output`, () => {
    request.beforeWrite?.();
    if (request.quiet) addWorksheetQuietly(output, `add ${request.producer.label} output`);
    else get().addDataset(output, undefined, request.intoFocused);
    useApp.setState((current) => ({ analysisResults: [...current.analysisResults, result] }));
  });
  get().setStatus(request.status ?? `added ${output.name}`);
  return { kind: "created", resultId: result.id, outputId: output.id };
}
