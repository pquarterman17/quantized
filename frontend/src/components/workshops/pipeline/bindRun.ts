// A run of recorded steps on a sheet: bind the sheet's columns to the ones the steps were recorded on, before
// anything runs (lib/recipeBatchBind.ts, the matcher Apply… and Batch… use). Shared by the file batch / folder
// run (runTemplate.ts) and the interactive Pipeline studio Run (usePipeline.ts).

import { deriveExpectations } from "../../../lib/recipeExpect";
import { bindForBatch, conformForBatch, type BatchBind, type MatchBy } from "../../../lib/recipeBatchBind";
import { conformErrorRoles, conformFilter } from "../../../lib/recipePreflight";
import { pipelineSource } from "../../../lib/pipelineSource";
import type { PipelineStep } from "../../../lib/pipeline";
import { excludedSet } from "../../../lib/rowstate";
import type { Dataset } from "../../../lib/types";
import { nextDatasetId, useApp } from "../../../store/useApp";

/** The working copy of `target` laid out like the recording input (the file itself is never reordered):
 *  added to the library, its id returned. */
export function addWorkingCopy(recipeName: string, target: Dataset, recipe: Parameters<typeof conformForBatch>[0], bind: BatchBind): string {
  const conformed = conformForBatch(recipe, target.data, bind);
  const filter = conformFilter(target.filter, conformed);
  const errorRoles = conformErrorRoles(target.errorRoles, conformed);
  const excluded = [...excludedSet(target)].sort((a, b) => a - b);
  const id = nextDatasetId();
  useApp.getState().addDataset({
    id,
    name: `${target.name} (${recipeName} input)`,
    data: { ...conformed.data, metadata: { ...conformed.data.metadata, recipe_working_copy: { recipe: recipeName, of: { id: target.id, name: target.name } } } },
    ...(excluded.length ? { excludedRows: excluded } : {}),
    ...(filter ? { filter } : {}),
    ...(errorRoles ? { errorRoles } : {}),
  });
  return id;
}

/** How the Pipeline studio's CURRENT steps bind to `target`, or null when nothing is known to compare with
 *  or the target IS the sheet they were recorded on (the run is then exactly what it always was).
 *  Recorded on a sheet: that sheet's columns are read now. Loaded template: its recorded input. */
export function bindInteractive(
  steps: readonly PipelineStep[], target: Dataset, datasets: readonly Dataset[], matchBy: MatchBy,
): { bind: BatchBind; recipe: Parameters<typeof conformForBatch>[0] } | null {
  const src = pipelineSource();
  if (!src) return null;
  let expects = src.expects;
  if (src.datasetId) {
    if (src.datasetId === target.id) return null;
    const recorded = datasets.find((d) => d.id === src.datasetId);
    if (!recorded) return null;
    expects = deriveExpectations(steps, recorded);
  } else if (!src.templateName) return null;
  const recipe = { steps, ...(expects ? { expects } : {}) };
  return { bind: bindForBatch(recipe, target, new Set(datasets.map((d) => d.id)), matchBy), recipe };
}
