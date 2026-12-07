// Saved results hold rows by position too (pass 23 U3 and U4). A row insert or delete moves what a live range, a parked
// tool's range and a named range mean (store/rowRangeShift); this moves the same positions where a RESULT recorded them:
//   * a saved fit (`Dataset.fitSpec`: `rowIds`, `fitRange`, `sourceRowCount`), so its recalculation keeps reading the SAME
//     data rows after rows above them were deleted;
//   * a saved peak table (`provenance.rowIds`, `provenance.fitRange`);
//   * a saved analysis result's settings (`parameters.settings.fitRange`: Baseline, Curve measurements, ...).
// The caller recorded its undo step first and its snapshot holds `datasets` and `analysisResults`, so one undo restores
// the sheet and the records together. A fit that read a row which was deleted is left as it was: its recalculation then
// refuses with the reason (lib/fitReplayRefusal) rather than refit on other rows. Signal-transform recipes: store/recipeRowShift.

import type { AnalysisResult, AnalysisResultValue } from "../lib/analysisResult";
import { shiftRecordedRows, type RecordedRows, type RowEdit } from "../lib/recordedRangeShift";
import { shiftForDelete, shiftForInsert } from "../lib/rowShift";
import type { Dataset } from "../lib/types";
import { shiftLinkedRecipe, shiftSignalStep } from "./recipeRowShift";
import { useApp } from "./useApp";

const shiftIds = (ids: readonly number[], edit: RowEdit): number[] =>
  edit.kind === "insert" ? shiftForInsert(ids, edit.at, edit.count) : shiftForDelete(ids, edit.deleted);

const lostRows = (ids: readonly number[], edit: RowEdit): boolean => edit.kind === "delete" && ids.some((r) => edit.deleted.has(r));

function shiftFit(d: Dataset, edit: RowEdit): Dataset {
  const spec = d.fitSpec;
  if (!spec || (spec.rowIds === undefined && !spec.fitRange)) return d;
  if (spec.rowIds && lostRows(spec.rowIds, edit)) return d; // a fitted row is gone: the replay says so, it never refits on others
  const fitRange = spec.fitRange ? shiftRecordedRows(spec.fitRange as RecordedRows, edit) : undefined;
  const rowIds = spec.rowIds ? shiftIds(spec.rowIds, edit) : undefined;
  return {
    ...d,
    fitSpec: {
      ...spec,
      ...(rowIds ? { rowIds, sourceRowCount: d.data.time.length } : {}),
      ...(fitRange ? { fitRange: fitRange as NonNullable<typeof spec.fitRange> } : {}),
    },
  };
}

function shiftPeaks(d: Dataset, edit: RowEdit): Dataset {
  const table = d.peakTable;
  const prov = table?.provenance;
  if (!table || !prov || (!prov.rowIds && !prov.fitRange)) return d;
  const fitRange = prov.fitRange ? shiftRecordedRows(prov.fitRange as RecordedRows, edit) : undefined;
  const rowIds = prov.rowIds ? shiftIds(prov.rowIds, edit) : undefined;
  return { ...d, peakTable: { ...table, provenance: { ...prov, ...(rowIds ? { rowIds } : {}), ...(fitRange ? { fitRange: fitRange as NonNullable<typeof prov.fitRange> } : {}) } } };
}

function shiftResult(r: AnalysisResult, datasetId: string, edit: RowEdit): AnalysisResult {
  if (r.sources.length !== 1 || r.sources[0].datasetId !== datasetId) return r;
  const settings = r.parameters?.["settings"];
  if (!settings || typeof settings !== "object" || Array.isArray(settings)) return r;
  const held = settings["fitRange"];
  if (!held || typeof held !== "object" || Array.isArray(held)) return r;
  const next = shiftRecordedRows(held as RecordedRows, edit);
  if (next === held) return r;
  return { ...r, parameters: { ...r.parameters, settings: { ...settings, fitRange: next as unknown as AnalysisResultValue } } };
}

/** Move every recorded row position on `datasetId` for one insert or delete (the sheet already holds its new rows). */
export function shiftRecordedRanges(datasetId: string, edit: RowEdit): void {
  const { datasets, analysisResults, macroSteps } = useApp.getState();
  const nextDatasets = datasets.map((d) => (d.id === datasetId ? shiftPeaks(shiftFit(d, edit), edit) : shiftLinkedRecipe(d, datasetId, edit)));
  const nextSteps = macroSteps.map((s) => shiftSignalStep(s, datasetId, edit)); // recorded signal steps and linked outputs: store/recipeRowShift
  const nextResults = analysisResults.map((r) => shiftResult(r, datasetId, edit));
  const dsSame = nextDatasets.every((d, i) => d === datasets[i]);
  const resSame = nextResults.every((r, i) => r === analysisResults[i]);
  const stepsSame = nextSteps.every((s, i) => s === macroSteps[i]);
  if (dsSame && resSame && stepsSame) return;
  useApp.setState({ ...(dsSame ? {} : { datasets: nextDatasets }), ...(resSame ? {} : { analysisResults: nextResults }), ...(stepsSame ? {} : { macroSteps: nextSteps }) });
}
