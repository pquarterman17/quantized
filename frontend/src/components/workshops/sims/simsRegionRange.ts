// The profile rows the SIMS Region tab measures over the tool's own subset range (shared range
// section, toolId "sims"). Depth is the time axis, so an X range is a depth range. The region's own
// limits (From / To) still apply inside the subset: the measure never reads a row the range left out.

import { fitRangeRefusal, fitRangeSet } from "../../../lib/analysisRangeRule";
import { analysisSelectionData, type AnalysisSelectionItem } from "../../../lib/analysisSelection";
import { simsSource } from "../../../lib/transformSims";
import type { DataStruct, Dataset } from "../../../lib/types";

export const SIMS_RANGE_NOUN = "SIMS range";

/** The fewest samples a region measure needs (a trapezoid has two). */
export const MIN_REGION_POINTS = 2;

/** The rows to measure, or the reason the chosen range is refused (never widened to the whole profile). */
export function simsRegionRows(ds: Dataset, item: AnalysisSelectionItem | null): { data: DataStruct; refusal: string | null } {
  if (!item || !fitRangeSet(item)) return { data: simsSource(ds), refusal: null };
  const sheet = ds.data.time.length;
  const shape = fitRangeRefusal(item, sheet, undefined, SIMS_RANGE_NOUN);
  if (shape) return { data: simsSource(ds), refusal: shape };
  const data = analysisSelectionData(ds, { ...item, xKey: null });
  return { data, refusal: fitRangeRefusal(item, sheet, { points: data.time.length, free: MIN_REGION_POINTS, need: "points" }, SIMS_RANGE_NOUN) };
}
