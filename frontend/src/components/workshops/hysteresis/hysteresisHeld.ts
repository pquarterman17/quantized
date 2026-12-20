// The held columns (temperature readings) of the rows a hysteresis run analyses, for telling several loops of
// one worksheet apart. Resolved exactly as `hysteresisInputs` resolves (H, M), so row i here is row i there.

import { resolveAnalysisInputs, ROW_POLICY } from "../../../lib/analysisInputs";
import type { AnalysisSelectionItem } from "../../../lib/analysisSelection";
import { heldTemperatureColumns, type HeldCandidate } from "../../../lib/hysteresisLoopRows";
import { ownXKey } from "../../../lib/perSeriesX";
import type { Dataset } from "../../../lib/types";
import { liveCurveRows } from "../../../store/curveRowsLive";

/** `keep[i]` is the position, among the analysed rows, of the i-th finite (H, M) pair. */
export function hysteresisHeld(
  ds: Dataset, xKey: number | null, yKey: number, selection: AnalysisSelectionItem | null | undefined, keep: readonly number[],
): HeldCandidate[] {
  const own = ownXKey(ds, xKey, yKey);
  const inputs = resolveAnalysisInputs({
    datasets: [ds], activeId: ds.id, selection, xKey: own, yKeys: [yKey],
    policy: selection ? ROW_POLICY.selection : ROW_POLICY.analysisView, curveRows: liveCurveRows(),
  });
  return inputs.ok ? heldTemperatureColumns(inputs.data, keep, [own, yKey]) : [];
}
