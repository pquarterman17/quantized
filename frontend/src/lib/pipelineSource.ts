// Where the steps in the Pipeline studio came from, so a Run on ANOTHER sheet can bind that sheet's columns to
// the ones the steps were recorded on (components/workshops/pipeline/bindRun.ts). Recorded steps address columns
// by position; they know nothing of the sheet they were recorded on.
//
// THE SOURCE IS KEPT PER STEP ID, not as a count or one source for the list: each recorded step remembers the
// sheet that was armed when it was recorded (a SNAPSHOT of its names, units, X and roles, refreshed when the
// recorder stops; never a live lookup, so record on A, delete A, Run on B still compares B with A). A Run judges
// the steps really in the list, so deleting, reordering, inserting, undo and redo cannot credit one sheet's steps
// to another; a list whose enabled steps come from more than one sheet is MIXED.
//
// A step has no known source when it came in some other way (a reopened workspace, a .dwk or imported steps, a
// script, a loaded template's reminted steps) or the recorder was armed with no active sheet. Session memory
// only; a leaf with no store imports, safe for the eager store. Only what the store calls lives here; what the
// lazy Pipeline code reads and writes is in lib/pipelineSourceLookup.ts, over the same state.

import type { RecipeExpectations } from "./recipeExpect";
import type { Dataset } from "./types";

export interface StepSource {
  /** The sheet the step was recorded on, and a snapshot of its columns (absent: no known source). */
  datasetId?: string;
  example?: Dataset;
}

export const sourceState: {
  owners: Map<string, StepSource>;
  armed: StepSource | null;
  loaded: { name: string; expects?: RecipeExpectations } | null;
} = { owners: new Map(), armed: null, loaded: null };

/** The columns of `ds` without its rows (a snapshot is for comparing names, units and roles, not data). */
export const columnsSnapshot = (ds: Dataset): Dataset => ({ ...ds, data: { ...ds.data, time: [], values: [] } });

/** The recorder was armed on this sheet (null: no active sheet); `stepCount`: the steps the list already holds. */
export function noteRecordingStarted(ds: Dataset | null, stepCount = 0): void {
  if (!stepCount) sourceState.owners.clear();
  sourceState.loaded = null;
  sourceState.armed = ds ? { datasetId: ds.id, example: columnsSnapshot(ds) } : {};
}

/** A step was recorded (or, with `own`, authored in the studio on that sheet). */
export function noteStepRecorded(id: string, own?: Dataset | null): void {
  sourceState.owners.set(id, own ? { datasetId: own.id, example: columnsSnapshot(own) } : sourceState.armed ?? {});
}

/** The recorder stopped: refresh the armed sheet's snapshot if it still exists (a recorded formula column is then
 *  part of what the steps address). The steps share the object, so all of them follow. */
export function refreshRecordingSource(ds: Dataset | undefined): void {
  const a = sourceState.armed;
  if (a && ds && ds.id === a.datasetId) a.example = columnsSnapshot(ds);
}

export function clearPipelineSource(): void {
  sourceState.owners.clear();
  sourceState.armed = null;
  sourceState.loaded = null;
}
