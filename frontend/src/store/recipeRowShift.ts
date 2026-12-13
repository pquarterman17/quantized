// Signal-transform recipes follow a row insert or delete on the worksheet they read, through the SAME shifter a saved
// result uses (lib/recordedRangeShift `shiftRecordedRows`; wave 40 lane row-shift-recipes). Two places hold such a recipe
// bound to ONE worksheet by an id:
//   * a linked signal output (`Dataset.analysisRecipe`): `derivedFrom.datasetId` is the source it recomputes from;
//   * a recorded pipeline step (`macroSteps`, kind "transform", op "signal"): `params.input.id` is the worksheet it ran on.
//     Its own `recipe.fitRange` is NOT rewritten (a run on another worksheet or from a template reads it as recorded);
//     the moved rows go in `params.input.fitRange`, used only by a run that reads that worksheet (lib/stepSheetRange).
// A recipe with a SECOND source (spectral cross-correlation) holds ONE WINDOW PER SHEET (owner decision 2026-12-13):
// `recipe.fitRange` is the first sheet's, `recipe.secondarySource.fitRange` the second's. An edit to a sheet moves only
// the window that is ABOUT that sheet (a linked output: by `derivedFrom` for the first, by `secondarySource.datasetId`
// for the second; a recorded step: `params.input` / `params.secondaryInput`, the moved copy of the second sheet's rows).
// NOT shifted, on purpose:
//   * a saved fit's pipeline step: it records `rowIds` + `sourceRowCount`, so a replay after any row-count change already
//     refuses (lib/fitReplayRefusal) and never reads other rows;
//   * a Curve Fit template or a Recipe Library template: a library item bound to no worksheet, its rows mean "rows 11 to
//     40 of whatever it is applied to". Only the LIVE `macroSteps` list is touched, never `templates`.
// Both holders sit in the caller's undo snapshot (`datasets`, `macroSteps`), so one undo restores them with the sheet.

import { shiftRecordedRows, type RecordedRows, type RowEdit } from "../lib/recordedRangeShift";
import type { PipelineStep } from "../lib/pipelineStep";
import type { Dataset } from "../lib/types";

type Held = { fitRange?: RecordedRows; secondarySource?: { datasetId?: string; fitRange?: RecordedRows } };

/** `recipe` with its FIRST sheet's recorded rows moved by `edit`; the same object when nothing moves. */
function shiftHeld<T extends Held>(recipe: T, edit: RowEdit): T {
  if (!recipe.fitRange) return recipe;
  const fitRange = shiftRecordedRows(recipe.fitRange, edit);
  return fitRange === recipe.fitRange ? recipe : { ...recipe, fitRange };
}

/** `recipe` with its SECOND sheet's window moved, when that sheet is `sheetId`. */
function shiftSecond<T extends Held>(recipe: T, sheetId: string, edit: RowEdit): T {
  const second = recipe.secondarySource;
  if (!second?.fitRange || second.datasetId !== sheetId) return recipe;
  const fitRange = shiftRecordedRows(second.fitRange, edit);
  return fitRange === second.fitRange ? recipe : { ...recipe, secondarySource: { ...second, fitRange } };
}

/** A linked output that reads `sheetId` (as its source or its second source): the matching window follows the sheet's rows. */
export function shiftLinkedRecipe(d: Dataset, sheetId: string, edit: RowEdit): Dataset {
  const recipe = d.analysisRecipe;
  if (!recipe) return d;
  let next = recipe as Held;
  if (d.derivedFrom?.datasetId === sheetId) next = shiftHeld(next, edit);
  next = shiftSecond(next, sheetId, edit);
  return next === (recipe as Held) ? d : { ...d, analysisRecipe: next as typeof recipe };
}

/** A recorded signal step that read `sheetId`: the rows moved for THAT worksheet only are stored beside the input reference
 *  (lib/stepSheetRange); `recipe.fitRange` stays as recorded for scripts, templates and other worksheets. The second sheet's
 *  moved rows go in `params.secondaryInput` ({ id, fitRange }), used only by a run that reads that same second sheet. */
export function shiftSignalStep(step: PipelineStep, sheetId: string, edit: RowEdit): PipelineStep {
  const p = step.params;
  const recipe = p["recipe"] as Held | undefined;
  if (step.kind !== "transform" || p["op"] !== "signal" || !recipe) return step;
  let params = p;
  const input = p["input"] as { id?: unknown; fitRange?: RecordedRows } | undefined;
  if (input?.id === sheetId && recipe.fitRange) {
    const held = input.fitRange ?? recipe.fitRange;
    const next = shiftRecordedRows(held, edit);
    if (next !== held) params = { ...params, input: { ...input, fitRange: next } };
  }
  const second = recipe.secondarySource;
  if (second?.datasetId === sheetId && second.fitRange) {
    const moved = p["secondaryInput"] as { id?: unknown; fitRange?: RecordedRows } | undefined;
    const held = moved?.id === sheetId && moved.fitRange ? moved.fitRange : second.fitRange;
    const next = shiftRecordedRows(held, edit);
    if (next !== held) params = { ...params, secondaryInput: { id: sheetId, fitRange: next } };
  }
  return params === p ? step : { ...step, params };
}
