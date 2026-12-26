// The half of lib/curveRowsGate.ts for the whole-worksheet tools (batches and the
// global fit), which are all lazy (bundle diet).

import { analysisCurveRowsGate, liveRowsNow } from "./curveRowsGate";

/** Why a tool that reads EVERY row of worksheet `datasetId` (a batch over worksheets, a global fit's members) cannot run on column
 *  `yKey` of the plot's own worksheet while the plot draws only some rows of that curve; null otherwise. A worksheet that is not
 *  the plot's reads all rows, which is right: no plot limits it. */
export function wholeSheetRowsRefusal(datasetId: string, yKey: number, n: number): string | null {
  const c = analysisCurveRowsGate(liveRowsNow(), datasetId, [yKey], n);
  return c.refusal ?? (c.span ? `the graph draws only ${c.span.label} of this curve, and this tool reads every row of the worksheet: clear the curve's rows in its popup, or use Curve Fit` : null);
}
