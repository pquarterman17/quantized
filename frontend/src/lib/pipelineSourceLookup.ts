// The lazy Pipeline code's side of lib/pipelineSource.ts (same state): what a Run reads, and what loading a template
// or duplicating a step writes. Kept out of the eager module (bundle budget).

import type { RecipeExpectations } from "./recipeExpect";
import { sourceState, type StepSource } from "./pipelineSource";

/** The source of step `id`, or undefined when it has none. */
export const stepSource = (id: string): StepSource | undefined => sourceState.owners.get(id);

/** The template loaded into the pipeline (its recorded input), if the steps are its. */
export const loadedTemplate = (): { name: string; expects?: RecipeExpectations } | null => sourceState.loaded;

/** A duplicate comes from the same sheet as its original. */
export function noteStepCopied(from: string, to: string): void {
  const o = sourceState.owners.get(from);
  if (o) sourceState.owners.set(to, o);
}

/** A template was loaded into the pipeline (its steps are new ids with no recorded sheet). */
export function noteTemplateLoaded(name: string, expects: RecipeExpectations | undefined): void {
  sourceState.owners.clear();
  sourceState.armed = null;
  sourceState.loaded = { name, ...(expects ? { expects } : {}) };
}
