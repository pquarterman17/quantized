// Curve measurements over the subset range (owner decisions 2026-11-29): the picked columns of the
// rows the tool's own range keeps, read through the shared resolver (the analysis view: excluded and
// filtered-out rows stay out; then the picked rows, the row range and the X range of the tool's own X
// pick). Refused, with the reason, never widened to the whole data. A measurement writes a table of
// positions, not a column per worksheet row, so the new-column rule (blank outside) does not apply.

import { fitRangeRefusal, fitRangeSet } from "../../../lib/analysisRangeRule";
import type { RangeWords } from "../../../lib/analysisRangeReplay";
import { resolveAnalysisInputs, ROW_POLICY } from "../../../lib/analysisInputs";
import type { AnalysisSelectionItem } from "../../../lib/analysisSelection";
import type { Dataset, DataStruct } from "../../../lib/types";
import { finiteColumns } from "../analysisextras/columnPicks";
import type { MeasureMode } from "./curveMeasureRun";
import { liveCurveRows } from "../../../store/curveRowsLive";

export type MeasureSubset = Pick<AnalysisSelectionItem, "rowIds" | "range" | "rowRange">;

export const MEASURE_NOUN = "measurement range";
/** The fewest finite points each measurement reads (calc.curve_measure: 2; the step estimate: 5). */
export const measureWords = (mode: MeasureMode): RangeWords => ({ noun: MEASURE_NOUN, min: mode === "step" ? 5 : 2 });

export const hasMeasureSubset = (item: MeasureSubset | null | undefined): boolean => !!item && (fitRangeSet(item) || item.rowIds !== null);

/** The range as the key of a result: a result made over other rows is not this one. */
export const measureRangeKey = (item: MeasureSubset | null | undefined): string =>
  item && hasMeasureSubset(item) ? JSON.stringify([item.range, item.rowRange, item.rowIds]) : "";

/** What bounds curve B. An X range is values of curve A's X column, so it bounds B only on the same worksheet
 *  with the same X column; otherwise the run is refused (never a silent wrong subset). Rows mean other points
 *  on another worksheet, so they bound A only there. */
export function secondCurveSubset(item: MeasureSubset | null, sameSheet: boolean, sameX: boolean): MeasureSubset | null {
  if (!item || (sameSheet && sameX)) return item;
  if (item.range) {
    throw new Error("The measurement range is X values of curve A's X column; curve B reads another X column or worksheet, so it cannot be bounded by it. Use rows on one worksheet, or Whole data.");
  }
  return sameSheet ? item : null;
}

/** The finite (x, y) columns of `picks` (-1 = the X / time axis) over the rows `subset` keeps. Throws the reason. */
export function measureColumns(
  ds: Dataset, picks: readonly [number, number], subset: MeasureSubset | null, mode: MeasureMode,
): { columns: number[][]; data: DataStruct } {
  const ranged = subset && hasMeasureSubset(subset) ? subset : null;
  const { noun, min } = measureWords(mode);
  const shape = fitRangeRefusal(ranged, ds.data.time.length, undefined, noun);
  if (shape) throw new Error(shape);
  const inputs = resolveAnalysisInputs({
    datasets: [ds], activeId: ds.id, yKeys: [picks[1]], xKey: picks[0], noX: true,
    selection: ranged ? { datasetId: ds.id, xKey: null, yKeys: [], errorBindings: [], errorKeys: {}, factorKeys: [], roi: null, ...ranged } : undefined,
    policy: ranged ? ROW_POLICY.selection : ROW_POLICY.analysisView, curveRows: liveCurveRows(),
  });
  if (!inputs.ok) throw new Error(inputs.reason);
  const columns = finiteColumns(inputs.data, picks);
  const points = columns[0]?.length ?? 0;
  if (points === 0) throw new Error("No row has a finite value in every picked column (blank or non-numeric cells), so there is nothing to analyse.");
  const few = fitRangeRefusal(ranged, ds.data.time.length, { points, free: min, need: "points" }, noun);
  if (few) throw new Error(few);
  return { columns, data: ds.data };
}
