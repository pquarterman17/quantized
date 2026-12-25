// Curve Fit -- the rows the Advanced tab's line, robust and model fits read: the same ones as the
// Fit button (curveFitRun.ts). The panel's Fit range (an X or row window, picked rows) and the
// rows a limited curve draws apply here too; a range that cannot apply refuses, never widens.

import { fitRangeRefusal } from "../../../lib/analysisRangeRule";
import { fitSelectionRefusal, selectedFitData, type FitSelection } from "../../../lib/fitselection";
import type { Dataset } from "../../../lib/types";
import { toolSelectionOf, useAnalysisSelection } from "../../../store/analysisSelection";
import { useApp } from "../../../store/useApp";
import { useCurveRows } from "../../../store/useCurveRows";

export interface AdvancedFitInputs {
  fit: FitSelection | null;
  /** Why there is no `fit`, or null when simply nothing is plotted. */
  refusal: string | null;
}

/** `key` changes whenever `read` would read other rows or channels (for a run's key); `read`
 *  takes the RESOLVED dataset. */
export function useAdvancedFitRows(datasetId: string | undefined): { key: string; read: (ds: Dataset) => AdvancedFitInputs } {
  const xKey = useApp((s) => s.xKey);
  const yKeys = useApp((s) => s.yKeys);
  const seriesOrder = useApp((s) => s.seriesOrder);
  const item = useAnalysisSelection((s) => toolSelectionOf(s, "curvefit")?.items.find((i) => i.datasetId === datasetId) ?? null);
  const curveRows = useCurveRows();
  const read = (ds: Dataset): AdvancedFitInputs => {
    const own = item && item.datasetId === ds.id ? item : undefined;
    const badRange = fitRangeRefusal(own, ds.data.time.length);
    if (badRange) return { fit: null, refusal: badRange };
    const x = own?.xKey ?? xKey;
    const y = own?.yKeys ?? yKeys;
    const fit = selectedFitData(ds, x, y, seriesOrder, own, "read");
    return { fit, refusal: fit ? null : fitSelectionRefusal(ds, x, y, seriesOrder, own, "read") };
  };
  return { key: JSON.stringify([item, curveRows]), read };
}
