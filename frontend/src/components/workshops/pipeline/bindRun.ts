// A run of recorded steps on a sheet: bind the sheet's columns to the ones the steps were recorded on, before
// anything runs (lib/recipeBatchBind.ts, the matcher Apply… and Batch… use). Shared by the file batch / folder
// run (runTemplate.ts) and the interactive Pipeline studio Run (usePipeline.ts).

import { deriveExpectations } from "../../../lib/recipeExpect";
import { bindForBatch, UNRECORDED_NOTE, type conformForBatch, type BatchBind, type MatchBy } from "../../../lib/recipeBatchBind";
import { pipelineSource } from "../../../lib/pipelineSource";
import type { PipelineStep } from "../../../lib/pipeline";
import type { Dataset } from "../../../lib/types";

/** How the Pipeline studio's CURRENT steps bind to `target`, or null when nothing is known to compare with
 *  or the target IS the sheet they were recorded on (the run is then exactly what it always was).
 *  Recorded on a sheet: that sheet's columns are read now. Loaded template: its recorded input. */
export const UNKNOWN_SOURCE_NOTE = "columns matched by position: the sheet these steps were recorded on is not known";

export function bindInteractive(
  steps: readonly PipelineStep[], target: Dataset, datasets: readonly Dataset[], matchBy: MatchBy,
): { bind: BatchBind; recipe: Parameters<typeof conformForBatch>[0] } | null {
  const src = pipelineSource();
  let expects = src?.expects;
  let unknown = !src || (!src.datasetId && !src.templateName);
  if (src?.datasetId) {
    if (src.datasetId === target.id) return null; // the recorded sheet: exactly as it always ran
    if (src.example) expects = deriveExpectations(steps, src.example); // the snapshot, not a live lookup
    else unknown = true;
  }
  const recipe = { steps, ...(expects ? { expects } : {}) };
  const bind = bindForBatch(recipe, target, new Set(datasets.map((d) => d.id)), unknown ? "position" : matchBy);
  // No source to compare with: by position (too few columns still refuses), and the run says so, never silently.
  return { bind: unknown ? { ...bind, notes: [UNKNOWN_SOURCE_NOTE, ...bind.notes.filter((n) => n !== UNRECORDED_NOTE && !n.startsWith("columns matched by position"))], matching: "position (no recorded names)" } : bind, recipe };
}
