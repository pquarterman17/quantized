// Curve Fit -- the rows the Advanced tab's line, robust and model fits read: the same ones as the
// Fit button (curveFitRun.ts). The panel's Fit range (an X or row window, picked rows) and the
// rows a limited curve draws apply here too; a range that cannot apply refuses, never widens.

import { fitRangeRefusal } from "../../../lib/analysisRangeRule";
import { fitSelectionRefusal, selectedFitData, type FitSelection } from "../../../lib/fitselection";
import { useLatestRef } from "../../../lib/previewKey";
import type { Dataset } from "../../../lib/types";
import { toolSelectionOf, useAnalysisSelection } from "../../../store/analysisSelection";
import { useApp } from "../../../store/useApp";
import { curveRowsOf } from "../../../store/curveRowsLive";
import { useCurveRows } from "../../../store/useCurveRows";

export interface AdvancedFitInputs {
  fit: FitSelection | null;
  /** Why there is no `fit`, or null when simply nothing is plotted. */
  refusal: string | null;
}

type AppState = ReturnType<typeof useApp.getState>;
type Plotted = Pick<AppState, "xKey" | "yKeys" | "seriesOrder">;

/** The panel's rows for `ds`, on the plotted channels given. */
export function readFitRows(ds: Dataset, { xKey, yKeys, seriesOrder }: Plotted): AdvancedFitInputs {
  const own = toolSelectionOf(useAnalysisSelection.getState(), "curvefit")?.items.find((i) => i.datasetId === ds.id);
  const badRange = fitRangeRefusal(own, ds.data.time.length);
  if (badRange) return { fit: null, refusal: badRange };
  const x = own?.xKey ?? xKey;
  const y = own?.yKeys ?? yKeys;
  const fit = selectedFitData(ds, x, y, seriesOrder, own, "read");
  return { fit, refusal: fit ? null : fitSelectionRefusal(ds, x, y, seriesOrder, own, "read") };
}

/** A run's key part: changes whenever `readFitRows` would read other rows or channels. */
export function fitRowsKey(datasetId: string | undefined, state: AppState): string {
  const item = toolSelectionOf(useAnalysisSelection.getState(), "curvefit")?.items.find((i) => i.datasetId === datasetId) ?? null;
  return JSON.stringify([item, curveRowsOf(state)]);
}

/** `fitRowsKey` as a render input, with the reader. `read` takes the RESOLVED dataset. */
export function useAdvancedFitRows(datasetId: string | undefined): { key: string; read: (ds: Dataset) => AdvancedFitInputs } {
  const item = useAnalysisSelection((s) => toolSelectionOf(s, "curvefit")?.items.find((i) => i.datasetId === datasetId) ?? null);
  const curveRows = useCurveRows();
  const xKey = useApp((s) => s.xKey);
  const yKeys = useApp((s) => s.yKeys);
  const seriesOrder = useApp((s) => s.seriesOrder);
  // The plotted channels as of NOW, read after a dataset resolves (they may move meanwhile).
  const plotted = useLatestRef({ xKey, yKeys, seriesOrder });
  return { key: JSON.stringify([item, curveRows]), read: (ds) => readFitRows(ds, plotted.current) };
}
