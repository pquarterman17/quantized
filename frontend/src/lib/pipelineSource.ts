// Where the steps in the Pipeline studio came from, so a Run on ANOTHER sheet can bind that sheet's columns to
// the ones the steps were recorded on (components/workshops/pipeline/bindRun.ts). Recorded steps address columns
// by position; they know nothing of the sheet they were recorded on.
//
// What is kept is a SNAPSHOT (names, units, X, error roles of the sheet as the recorder was armed, refreshed
// when it stops), never a live lookup: record on sheet A, delete A, Run on B must still compare B with A.
//
// The source is UNKNOWN (and a Run says so, by position) when: the recorder was armed with no active sheet;
// the steps came in some other way (a reopened workspace, a .dwk or imported steps, a script: this memory is
// session-only); or a template without a recorded input was loaded. Undo/redo of the step list does not change
// the source (the sheet the list was last recorded on stays remembered). Session memory only; a leaf with no
// store imports, safe for the eager store.

import type { RecipeExpectations } from "./recipeExpect";
import type { Dataset } from "./types";

export interface PipelineSource {
  /** Recording: the sheet that was active when the recorder was armed, and a snapshot of its columns. */
  datasetId?: string;
  example?: Dataset;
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

/** The recorder was armed on this sheet (null: none active, the source is unknown). */
export function noteRecordingStarted(ds: Dataset | null): void {
  source = ds ? { datasetId: ds.id, example: columnsSnapshot(ds) } : null;
}

/** The recorder stopped: refresh the snapshot from the sheet if it still exists (a recorded formula column
 *  is then part of what the steps address). */
export function refreshRecordingSource(ds: Dataset | undefined): void {
  if (source?.datasetId && ds && ds.id === source.datasetId) source = { ...source, example: columnsSnapshot(ds) };
}

/** A template was loaded into the pipeline. */
export function noteTemplateLoaded(templateName: string, expects: RecipeExpectations | undefined): void {
  source = { templateName, ...(expects ? { expects } : {}) };
}

export function clearPipelineSource(): void {
  source = null;
}
