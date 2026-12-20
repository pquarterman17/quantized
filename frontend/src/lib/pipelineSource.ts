// Where the steps in the Pipeline studio came from, so a Run on ANOTHER sheet can bind that sheet's columns to
// the ones the steps were recorded on (components/workshops/pipeline/bindRun.ts). Recorded steps address columns
// by position; they know nothing of the sheet they were recorded on.
//
// What is kept is a SNAPSHOT (names, units, X, error roles of the sheet as the recorder was armed, refreshed
// when it stops), never a live lookup: record on sheet A, delete A, Run on B must still compare B with A.
//
// ONE SEGMENT PER ARMING. Arm on A, record, stop, switch to B, arm again, record: the first steps came from A
// and the later ones from B. Each arming starts a segment (`from`: how many steps the list already held), so a
// list with steps from more than one sheet is known to be MIXED and is never run as if it were all one sheet's.
//
// The source is UNKNOWN (and a Run says so, by position) when: the recorder was armed with no active sheet;
// the steps came in some other way (a reopened workspace, a .dwk or imported steps, a script: this memory is
// session-only); or a template without a recorded input was loaded. Undo/redo of the step list does not change
// the segments (a segment that no longer holds a step is ignored). Session memory only; a leaf with no store
// imports, safe for the eager store.

import type { RecipeExpectations } from "./recipeExpect";
import type { Dataset } from "./types";

export interface SourceSegment {
  /** The sheet that was active when the recorder was armed, and a snapshot of its columns. */
  datasetId: string;
  example: Dataset;
  /** How many steps the list held when the recorder was armed: this segment is the steps from here on. */
  from: number;
}

export interface PipelineSource {
  segments?: SourceSegment[];
  /** Armed with no active sheet: steps from here on have no known source. */
  unknownFrom?: number;
  /** A loaded template: its name and what it recorded of its input (absent for an old template). */
  templateName?: string;
  expects?: RecipeExpectations;
}

let source: PipelineSource | null = null;

export const pipelineSource = (): PipelineSource | null => source;

/** The columns of `ds` without its rows (a snapshot is for comparing names, units and roles, not data). */
export function columnsSnapshot(ds: Dataset): Dataset {
  return { ...ds, data: { ...ds.data, time: [], values: [] } };
}

/** The recorder was armed on this sheet while the list held `stepCount` steps (null: no active sheet). */
export function noteRecordingStarted(ds: Dataset | null, stepCount = 0): void {
  const base = source?.segments || source?.unknownFrom !== undefined ? source : null;
  const seg = ds ? [{ datasetId: ds.id, example: columnsSnapshot(ds), from: stepCount }] : [];
  if (stepCount === 0 || !base) source = { segments: seg, ...(ds ? {} : { unknownFrom: stepCount }) };
  else if (ds) source = { ...base, segments: [...(base.segments ?? []), ...seg] };
  else source = { ...base, unknownFrom: base.unknownFrom ?? stepCount };
}

/** The recorder stopped: refresh the last segment's snapshot from its sheet if it still exists (a recorded
 *  formula column is then part of what the steps address). */
export function refreshRecordingSource(ds: Dataset | undefined): void {
  const segs = source?.segments;
  const last = segs?.[segs.length - 1];
  if (source && segs && last && ds && ds.id === last.datasetId) {
    source = { ...source, segments: [...segs.slice(0, -1), { ...last, example: columnsSnapshot(ds) }] };
  }
}

/** A template was loaded into the pipeline. */
export function noteTemplateLoaded(templateName: string, expects: RecipeExpectations | undefined): void {
  source = { templateName, ...(expects ? { expects } : {}) };
}

export function clearPipelineSource(): void {
  source = null;
}

/** The segments that still hold at least one of the `stepCount` steps now in the list, and whether some of
 *  those steps have no known source (armed with no sheet, or steps that predate the first arming). */
export function liveSegments(stepCount: number): { segments: SourceSegment[]; unknownSteps: boolean } {
  const segs = source?.segments ?? [];
  const live = segs.filter((seg, i) => seg.from < stepCount && (segs[i + 1]?.from ?? stepCount) > seg.from);
  const firstFrom = live[0]?.from ?? stepCount;
  const unknownUnarmed = firstFrom > 0 || (source?.unknownFrom !== undefined && source.unknownFrom < stepCount);
  return { segments: live, unknownSteps: unknownUnarmed };
}
