// Write the durable fit-curve records (lib/fitCurveRecord.ts) of a fit that just drew its curve. The store half loads on
// first use, so a workshop that never fits never pays for it.

import type { FitCurveRecordInput } from "../../../lib/fitCurveRecord";
import { onLoadFailure, runLazy } from "../../../lib/runLazy";

export function publishFitRecords(records: FitCurveRecordInput | null | readonly (FitCurveRecordInput | null)[]): void {
  const list = (Array.isArray(records) ? records : [records]).filter((r): r is FitCurveRecordInput => r !== null);
  if (!list.length) return;
  void runLazy("Saving the fit record", () => import("../../../store/fitCurveRecordStore"))
    .then((m) => list.forEach((r) => m.publishFitCurveRecord(r)))
    .catch(onLoadFailure);
}
