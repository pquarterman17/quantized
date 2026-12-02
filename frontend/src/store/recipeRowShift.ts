// Signal-transform recipes follow a row insert or delete on the worksheet they read, through the SAME shifter a saved
// result uses (lib/recordedRangeShift `shiftRecordedRows`; wave 40 lane row-shift-recipes). Two places hold such a recipe
// bound to ONE worksheet by an id:
//   * a linked signal output (`Dataset.analysisRecipe`): `derivedFrom.datasetId` is the source it recomputes from;
//   * a recorded pipeline step (`macroSteps`, kind "transform", op "signal"): `params.input.id` is the worksheet it ran on.
//     Its own `recipe.fitRange` is NOT rewritten (a run on another worksheet or from a template reads it as recorded);
//     the moved rows go in `params.input.fitRange`, used only by a run that reads that worksheet (lib/stepSheetRange).
// NOT shifted, on purpose:
//   * a recipe with a second source (spectral cross-correlation): one window is read from TWO worksheets, so an edit to
//     one of them cannot say which rows the window means. It is left as recorded (the saved-results rule for multi-source);
//   * a saved fit's pipeline step: it records `rowIds` + `sourceRowCount`, so a replay after any row-count change already
//     refuses (lib/fitReplayRefusal) and never reads other rows;
//   * a Curve Fit template or a Recipe Library template: a library item bound to no worksheet, its rows mean "rows 11 to
//     40 of whatever it is applied to". Only the LIVE `macroSteps` list is touched, never `templates`.
// Both holders sit in the caller's undo snapshot (`datasets`, `macroSteps`), so one undo restores them with the sheet.

import { shiftRecordedRows, type RecordedRows, type RowEdit } from "../lib/recordedRangeShift";
import type { PipelineStep } from "../lib/pipelineStep";
import type { Dataset } from "../lib/types";

type Held = { fitRange?: RecordedRows; secondarySource?: unknown };

/** `recipe` with its recorded rows moved by `edit`; the same object when nothing moves or the recipe is not shiftable. */
function shiftHeld<T extends Held>(recipe: T, edit: RowEdit): T {
  if (!recipe.fitRange || recipe.secondarySource) return recipe;
  const fitRange = shiftRecordedRows(recipe.fitRange, edit);
  return fitRange === recipe.fitRange ? recipe : { ...recipe, fitRange };
}

/** A linked output of `sourceId`: its recipe's rows follow the source's rows. */
export function shiftLinkedRecipe(d: Dataset, sourceId: string, edit: RowEdit): Dataset {
  const recipe = d.analysisRecipe;
  if (!recipe || d.derivedFrom?.datasetId !== sourceId) return d;
  const next = shiftHeld(recipe as Held, edit);
  return next === recipe ? d : { ...d, analysisRecipe: next as typeof recipe };
}

/** A recorded signal step that ran on `datasetId`: the rows moved for THAT worksheet only are stored beside the input
 *  reference (lib/stepSheetRange); `recipe.fitRange` stays as recorded for scripts, templates and other worksheets. */
export function shiftSignalStep(step: PipelineStep, datasetId: string, edit: RowEdit): PipelineStep {
  const p = step.params;
  const input = p["input"] as { id?: unknown; fitRange?: RecordedRows } | undefined;
  const recipe = p["recipe"] as Held | undefined;
  if (step.kind !== "transform" || p["op"] !== "signal" || input?.id !== datasetId || !recipe?.fitRange || recipe.secondarySource) return step;
  const held = input.fitRange ?? recipe.fitRange;
  const next = shiftRecordedRows(held, edit);
  return next === held ? step : { ...step, params: { ...p, input: { ...input, fitRange: next } } };
}
