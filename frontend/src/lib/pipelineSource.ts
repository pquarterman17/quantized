// Where the steps in the Pipeline studio came from, so a Run on ANOTHER sheet can bind that sheet's columns to
// the ones the steps were recorded on (components/workshops/pipeline/bindRun.ts). Recorded steps address columns
// by position; they know nothing of the sheet they were recorded on. Session memory only (like the step list's
// own "recording" state): a tiny leaf with no imports, safe for the eager store.

import type { RecipeExpectations } from "./recipeExpect";

export interface PipelineSource {
  /** Recording: the sheet that was active when the recorder was armed. */
  datasetId?: string;
  /** A loaded template: its name and what it recorded of its input (absent for an old template). */
  templateName?: string;
  expects?: RecipeExpectations;
}

let source: PipelineSource | null = null;

export const pipelineSource = (): PipelineSource | null => source;

/** The recorder was armed on this sheet (null: none active, the source is unknown). */
export function noteRecordingStarted(datasetId: string | null): void {
  source = datasetId ? { datasetId } : null;
}

/** A template was loaded into the pipeline. */
export function noteTemplateLoaded(templateName: string, expects: RecipeExpectations | undefined): void {
  source = { templateName, ...(expects ? { expects } : {}) };
}

export function clearPipelineSource(): void {
  source = null;
}
