// The ONE write of a tool's X range. A typed From / To, a drag across the plot, an offer button and a drag of an
// edge line all end here, so they set the same fields on the same selection item and can never disagree about
// what a range is (a row range and an X range are exclusive; picked rows are left alone).

import type { AnalysisRangeSelection } from "../lib/analysisSelection";
import { useAnalysisSelection } from "./analysisSelection";

export function writeRangeX(toolId: string, datasetId: string, lo: number, hi: number, source: AnalysisRangeSelection["source"]): void {
  useAnalysisSelection.getState().updateItem(datasetId, { range: { lo, hi, source }, rowRange: null }, toolId);
}
