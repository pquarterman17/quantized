// A run of recorded steps on a sheet: bind the sheet's columns to the ones the steps were recorded on, before
// anything runs (lib/recipeBatchBind.ts, the matcher Apply… and Batch… use). Shared by the file batch / folder
// run (runTemplate.ts) and the interactive Pipeline studio Run (usePipeline.ts).

import { deriveExpectations } from "../../../lib/recipeExpect";
import { bindForBatch, UNRECORDED_NOTE, type conformForBatch, type BatchBind, type MatchBy } from "../../../lib/recipeBatchBind";
import { loadedTemplate, stepSource } from "../../../lib/pipelineSourceLookup";
import type { PipelineStep } from "../../../lib/pipeline";
import { runnableSteps } from "../../../lib/recipePreflight";
import type { Dataset } from "../../../lib/types";

/** The segments that still hold at least one of the `stepCount` steps now in the list, and whether some of
 *  those steps have no known source (armed with no sheet, or steps that predate the first arming). Kept here,
 *  not in lib/pipelineSource.ts, so the eager store carries only the recording notes. */
export const UNKNOWN_SOURCE_NOTE = "columns matched by position: the sheet these steps were recorded on is not known";
export const MIXED_SOURCE_NOTE = (names: string[]) =>
  `columns matched by position: these steps were recorded on more than one sheet (${names.join(", ")})`;

/** How the Pipeline studio's CURRENT steps bind to `target`, or null when the target IS the one sheet they were
 *  all recorded on (the run is then exactly what it always was).
 *  - Recorded on one sheet: compared with the SNAPSHOT taken when recording started (the sheet may be gone).
 *  - Loaded template: its recorded input.
 *  - Steps from more than one sheet, or from none known: by position, with a note saying so (too few columns
 *    still refuses), never silently. */
export function bindInteractive(
  steps: readonly PipelineStep[], target: Dataset, datasets: readonly Dataset[], matchBy: MatchBy,
): { bind: BatchBind; recipe: Parameters<typeof conformForBatch>[0] } | null {
  const tpl = loadedTemplate();
  let expects = tpl?.expects;
  let note: string | null = null;
  if (!tpl) {
    // Judged by the steps that really run (enabled ones; a disabled step reads nothing), each by its own source.
    const own = runnableSteps(steps).map((s) => stepSource(s.id));
    const ids = [...new Set(own.map((o) => o?.datasetId))];
    if (own.length === 0 || own.some((o) => !o?.datasetId || !o.example)) note = UNKNOWN_SOURCE_NOTE;
    else if (ids.length > 1) note = MIXED_SOURCE_NOTE([...new Set(own.map((o) => o!.example!.name))]);
    else if (ids[0] === target.id) return null; // the one sheet they were all recorded on: exactly as it always ran
    else expects = deriveExpectations(steps, own[own.length - 1]!.example!); // the snapshot, not a live lookup
  }
  const recipe = { steps, ...(expects ? { expects } : {}) };
  const bind = bindForBatch(recipe, target, new Set(datasets.map((d) => d.id)), note ? "position" : matchBy);
  if (!note) return { bind, recipe };
  return { bind: { ...bind, notes: [note, ...bind.notes.filter((n) => n !== UNRECORDED_NOTE && !n.startsWith("columns matched by position"))], matching: "position (no recorded names)" }, recipe };
}
