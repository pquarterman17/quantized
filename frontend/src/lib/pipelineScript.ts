// The exported script (Pipeline panel, Macro card): `pipelineToPython` with the columns the steps were recorded on,
// so the script refuses a file it would read wrongly.

import { pipelineToPython } from "./pipeline";
import { loadedTemplate, stepSource } from "./pipelineSourceLookup";
import type { PipelineStep } from "./pipelineStep";
import { deriveExpectations, inputSegment, type RecipeExpectations } from "./recipeExpect";
import { runnableSteps } from "./recipePreflight";
import { widthBounds, type WidthBounds } from "./recipeWidth";

/** The loaded template's recorded input, else that of the one sheet every step was recorded on (else unknown). */
export function scriptExpects(steps: readonly PipelineStep[]): (RecipeExpectations & { widthBounds?: WidthBounds }) | undefined {
  const template = loadedTemplate();
  if (template) {
    const bounds = template.expects && widthBounds(steps, template.expects);
    return bounds ? { ...template.expects!, widthBounds: bounds } : template.expects;
  }
  // Only the steps that read the input: a later step runs on a transform's output, another sheet by design.
  const own = runnableSteps(inputSegment(steps)).map((s) => stepSource(s.id));
  const example = own[own.length - 1]?.example;
  const oneSheet = example && own.every((o) => o?.datasetId === own[0]?.datasetId);
  return oneSheet ? deriveExpectations(steps, example) : undefined;
}

export const pipelineToScript = (steps: readonly PipelineStep[]): string => pipelineToPython(steps, scriptExpects(steps));
