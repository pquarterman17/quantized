// The exported script (Pipeline panel, Macro card): `pipelineToPython` with the columns the steps were recorded on,
// so the script refuses a file it would read wrongly.

import { pipelineToPython } from "./pipeline";
import { loadedTemplate, stepSource } from "./pipelineSourceLookup";
import type { PipelineStep } from "./pipelineStep";
import { deriveExpectations, type RecipeExpectations } from "./recipeExpect";
import { runnableSteps } from "./recipePreflight";

/** The loaded template's recorded input, else that of the one sheet every step was recorded on (else unknown). */
export function scriptExpects(steps: readonly PipelineStep[]): RecipeExpectations | undefined {
  const template = loadedTemplate();
  if (template) return template.expects;
  const own = runnableSteps(steps).map((s) => stepSource(s.id));
  const example = own[own.length - 1]?.example;
  const oneSheet = example && own.every((o) => o?.datasetId === own[0]?.datasetId);
  return oneSheet ? deriveExpectations(steps, example) : undefined;
}

export const pipelineToScript = (steps: readonly PipelineStep[]): string => pipelineToPython(steps, scriptExpects(steps));
