// The row range a result is SAVED under (owner decision OG20; the contract is
// plans/ROW_RANGE_CONTRACT.md 3.3 and 9.1). A tool that narrowed its input to a
// row range computed its result on those rows only, so the save records the
// window (lib/inputRowRange.ts) instead of refusing: a snapshot result keeps it in
// its envelope, a committed output worksheet in a private metadata key, both gated
// at the v9 rung so an older release refuses the file rather than show the result
// as if it had read every row.
//
// Only producers that READ the range are listed: a tool that does not narrow
// (Signal Processing, Curie-Weiss, a transform) saves under a range as it always
// did and records nothing. A batch run records its rows in the existing `rowRuns`
// key, and a statistical test's record counts the rows it read; neither is here.
//
// What the save still refuses (fail closed): a range whose rows were all deleted
// (`was`) or that runs past the sheet. The tool refuses to compute on such a range,
// so a result under it can only be a stale snapshot, and recording the window would
// describe rows the tool did not read.
//
// The range is read from the live shared selection at save time, as the tools read it
// when they compute: a tool recomputes on every range change, so the two agree.

import type { AnalysisSelection } from "../lib/analysisSelection";
import { readRecordedRowRange, recordRowRange, rowRangeRecordRefusal, type RecordedRowRange, type SourceRowRange } from "../lib/inputRowRange";
import { FIT_MODEL_PRODUCER } from "../lib/fitModelRecipe";
import type { RowRange } from "../lib/rowRange";
import { recordXRange, type RecordedXRange } from "../lib/savedXRange";
import { CLUSTER_RESULT, TIME_SERIES_RESULT } from "../lib/toolResultKinds";
import type { Dataset } from "../lib/types";
import { rowRangeOn, toolSelectionOf, useAnalysisSelection } from "./analysisSelection";

/** Snapshot results (their tables live in the envelope). */
const RANGED_SNAPSHOT_PRODUCERS: ReadonlySet<string> = new Set([
  "distribution-analysis", "fit-y-by-x", "variability-analysis", "outlier-screening", "multivariate-analysis",
  FIT_MODEL_PRODUCER, TIME_SERIES_RESULT, CLUSTER_RESULT,
]);

/** Committed output worksheets. */
const RANGED_OUTPUT_PRODUCERS: ReadonlySet<string> = new Set([
  "curve-measure", "optical-gap", "spectro-extras", "time-series", "tabulate", "surface-fit", "ellipse-fit",
  "multivar-cluster", "multivar-ext", "km-curve", "row-t-tests", "fit-model-columns",
]);

/** Producers whose tool carries its own subset range (store/analysisRangeSeed RANGE_TOOLS): the range they save under is
 *  read from THAT tool's selection, never from whichever window owns the shared one. */
const PRODUCER_TOOL: Readonly<Record<string, string>> = {
  "distribution-analysis": "distribution", "outlier-screening": "outlier-screening", "multivariate-analysis": "multivar",
  "multivar-cluster": "multivar", "multivar-ext": "multivar", [CLUSTER_RESULT]: "multivar",
  "km-curve": "stats-tests", "row-t-tests": "stats-tests", "statistical-test": "stats-tests",
  "fit-y-by-x": "fit-y-by-x", "variability-analysis": "variability", [FIT_MODEL_PRODUCER]: "fit-model",
  "fit-model-columns": "fit-model", tabulate: "tabulate", [TIME_SERIES_RESULT]: "time-series", "time-series": "time-series",
};

/** The range tool whose own slot a producer's result reopens on (undefined: the shared one). */
export const rangeToolOfProducer = (producerId: string): string | undefined => PRODUCER_TOOL[producerId];

/** The selection a producer's range is read from: its own tool's slot, or undefined (the shared one) for any other. */
const selectionOfProducer = (producerId: string): AnalysisSelection | null | undefined => {
  const tool = PRODUCER_TOOL[producerId];
  // A tool that is not open has no slot: its producer then reads the shared worksheet range, as it always did.
  return tool === undefined ? undefined : toolSelectionOf(useAnalysisSelection.getState(), tool) ?? undefined;
};

/** The worksheet rows a tool's SELECTED rows pick are not a window a result can record, so a result that read them is
 *  never saved: it would reopen on every row. Set on a source's item, in the tool's own slot. */
export const SELECTED_ROWS_REFUSAL = "These results read selected rows, which a saved result cannot record. Use a Rows range instead, or Whole data.";

/** An X range is no window most outputs can record (their record holds worksheet rows). Only the producers in `X_RECORDING`
 *  record one, in `parameters.xRange` (lib/savedXRange.ts); every other producer's save refuses under one. Set on a source's
 *  item, in the tool's own slot. */
export const X_RANGE_REFUSAL = "This result read an X range, which a saved result cannot record. Use a Rows range instead, or Whole data.";

/** Fit model's two producers: the snapshot result and its Save columns output worksheet. Their window is on a chosen predictor. */
const FIT_MODEL_PRODUCERS: ReadonlySet<string> = new Set([FIT_MODEL_PRODUCER, "fit-model-columns"]);

/** The producers that record an X window, snapshot results and their "Add as worksheet" outputs alike: Time series (on the
 *  worksheet X) and Fit model (on its chosen predictor). The output records it in the result's `parameters.xRange`, the
 *  same key and predicate (lib/recordedXRangeReplay.ts) the snapshot uses. */
const X_RECORDING: ReadonlySet<string> = new Set([TIME_SERIES_RESULT, "time-series", ...FIT_MODEL_PRODUCERS]);

/** Why a result read under the producer's own slot cannot be saved at all (rows it cannot record), or null. */
export const unrecordableRange = (producerId: string, sourceId: string): string | null => {
  const item = selectionOfProducer(producerId)?.items.find((entry) => entry.datasetId === sourceId);
  if (item?.rowIds) return SELECTED_ROWS_REFUSAL;
  return item?.range && !X_RECORDING.has(producerId) ? X_RANGE_REFUSAL : null;
};

export interface SavedRange {
  /** One entry per source, in order; null = that source has no range. */
  ranges: (RecordedRowRange | null)[];
  /** The status line that refuses the save, or null. */
  refusal: string | null;
}

function rangesFor(producers: ReadonlySet<string>, producerId: string, sources: readonly Dataset[], what: string, passed?: AnalysisSelection | null): SavedRange {
  const ranges: (RecordedRowRange | null)[] = [];
  if (!producers.has(producerId)) return { ranges: sources.map(() => null), refusal: null };
  const own = selectionOfProducer(producerId);
  const selection = own === undefined ? passed : own;
  for (const source of sources) {
    const unrecordable = unrecordableRange(producerId, source.id);
    if (unrecordable) return { ranges: [], refusal: unrecordable };
    const live: RowRange | null = selection === undefined ? rowRangeOn(source.id) : rowRangeOn(source.id, selection);
    if (!live) { ranges.push(null); continue; }
    const rows = source.data.time.length;
    const refusal = rowRangeRecordRefusal(live, rows, what);
    if (refusal) return { ranges: [], refusal };
    ranges.push(recordRowRange(live, rows));
  }
  return { ranges, refusal: null };
}

/** The X window a Time series or Fit model snapshot of `source` is saved under (its own slot), or null. Fit model's is
 *  recorded with the column it was read on (`rangeCol`); a window whose column the slot does not know is never saved. */
export function snapshotSaveXRange(producerId: string, source: Dataset): RecordedXRange | null {
  if (!X_RECORDING.has(producerId)) return null;
  const item = selectionOfProducer(producerId)?.items.find((entry) => entry.datasetId === source.id);
  if (!item?.range) return null;
  if (!FIT_MODEL_PRODUCERS.has(producerId)) return recordXRange(item.range, source.data.metadata?.["x_column_name"]);
  const col = item.rangeCol;
  if (col === undefined || col === null) return null;
  return recordXRange(item.range, col < 0 ? source.data.metadata?.["x_column_name"] : source.data.labels[col], col);
}

/** The X window `producerId` saves `source` under, checked: the window, or why it cannot be saved. `rows` is the row window
 *  read beside it (the tool keeps the two exclusive). Fail closed: a window whose column is not known (or gone) would save as
 *  a result on every row. One predicate for the snapshot save and the output commit. */
function checkedXWindow(producerId: string, source: Dataset, what: string, rows: RecordedRowRange | null): { xRange: RecordedXRange | null; refusal: string | null } {
  const xRange = snapshotSaveXRange(producerId, source);
  const held = FIT_MODEL_PRODUCERS.has(producerId) ? selectionOfProducer(producerId)?.items.find((entry) => entry.datasetId === source.id) : undefined;
  const orphan = held?.range && (!xRange || (xRange.col !== undefined && xRange.col >= source.data.labels.length))
    ? `${what} cannot be saved: its X range is on a column the model no longer reads. Choose the column again, or Whole data.` : null;
  // The two windows are exclusive in the tool (setting one clears the other); a slot holding both is not a window to record.
  const shape = xRange && !(xRange.lo <= xRange.hi) ? `${what} cannot be saved: the X range runs From above To. Nothing was saved.`
    : xRange && rows ? `${what} cannot be saved: it read both an X range and a row range. Use one, or Whole data.` : null;
  return { xRange: shape || orphan ? null : xRange, refusal: orphan ?? shape };
}

/** The range a snapshot result of `producerId` on `source` is saved under. */
export function snapshotSaveRange(producerId: string, source: Dataset, what: string): { range: RecordedRowRange | null; xRange: RecordedXRange | null; refusal: string | null } {
  const { ranges, refusal } = rangesFor(RANGED_SNAPSHOT_PRODUCERS, producerId, [source], what);
  if (refusal) return { range: null, xRange: null, refusal };
  return { range: ranges[0] ?? null, ...checkedXWindow(producerId, source, what, ranges[0] ?? null) };
}

/** The X window a committed output worksheet of `producerId` (Time series, Fit model's Save columns) is saved under, or the
 *  reason it cannot be. `rows` is the row window `outputSaveRanges` found for the same source. */
export function outputSaveXRange(producerId: string, source: Dataset, what: string, rows: RecordedRowRange | null): { xRange: RecordedXRange | null; refusal: string | null } {
  return RANGED_OUTPUT_PRODUCERS.has(producerId) && X_RECORDING.has(producerId) ? checkedXWindow(producerId, source, what, rows) : { xRange: null, refusal: null };
}

/** The X window a commit of `producerId` on `sourceId` would read, for its key (unvalidated, like `liveOutputRanges`). */
export function liveOutputXRange(producerId: string, sourceId: string, passed?: AnalysisSelection | null): RecordedXRange | null {
  if (!RANGED_OUTPUT_PRODUCERS.has(producerId) || !X_RECORDING.has(producerId)) return null;
  const selection = selectionOfProducer(producerId) ?? passed;
  const item = selection?.items.find((entry) => entry.datasetId === sourceId);
  return item?.range ? { lo: item.range.lo, hi: item.range.hi, ...(FIT_MODEL_PRODUCERS.has(producerId) && typeof item.rangeCol === "number" ? { col: item.rangeCol } : {}) } : null;
}

/** The ranges a committed output of `producerId` is saved under, one per source. */
export function outputSaveRanges(producerId: string, sources: readonly Dataset[], what: string, selection?: AnalysisSelection | null): SavedRange {
  return rangesFor(RANGED_OUTPUT_PRODUCERS, producerId, sources, what, selection);
}

/** The live windows a commit of `producerId` over `sourceIds` would read, as `[from, to]` per source (null =
 *  none; a range whose rows are gone reads as none, because the commit refuses it). Unvalidated: the commit key
 *  only needs to tell one window from another, and a view can show "already added" before it commits. */
export function liveOutputRanges(producerId: string, sourceIds: readonly string[], passed?: AnalysisSelection | null): (readonly [number, number] | null)[] {
  if (!RANGED_OUTPUT_PRODUCERS.has(producerId)) return sourceIds.map(() => null);
  const own = selectionOfProducer(producerId);
  const selection = own === undefined ? passed : own;
  return sourceIds.map((id) => {
    const live = selection === undefined ? rowRangeOn(id) : rowRangeOn(id, selection);
    return live && live.was === undefined ? [live.from, live.to] as const : null;
  });
}

/** The ranged sources as the entries an output worksheet records. */
export function sourceRowRanges(sources: readonly Dataset[], ranges: readonly (RecordedRowRange | null)[]): SourceRowRange[] {
  return sources.flatMap((source, index) => {
    const range = readRecordedRowRange(ranges[index]);
    return range ? [{ ...range, datasetId: source.id }] : [];
  });
}
