// The Select rows box on one panel of a per-channel STACK: which sheet rows its drawn points are. A stack panel is a
// single-series payload fetched for the sheet's analysis view (excluded and filtered-out rows pruned, the plot's row
// window applied: `components/Stage/stackRows.ts`), so a panel point j is row j of that view and its sheet row is
// `rowIds[j]`. That holds only while the payload is the view one-to-one, so it is VERIFIED, point by point, against the
// sheet's own X and the channel it was cut from, and refused otherwise: a server-decimated payload, a per-series X, a
// log axis that dropped non-positive points. Never guessed by position. Pure; loaded on demand from
// Stage/usePanelBoxSelect.ts.

import type { PanelBoxPick } from "./panelBoxRows";
import type { PlotPayload } from "./plotdata";
import { rowsInBox, rowsInRange } from "./plotPointMask";
import { rangedAnalysisView } from "./rangedView";
import type { RowRange } from "./rowRange";
import type { Dataset } from "./types";

export const STACK_UNTRACEABLE =
  "this panel's points are not the sheet's rows one-to-one (a reduced or per-series-X plot). Select in the worksheet, or on the single plot";

const same = (a: number | null | undefined, b: number | null | undefined): boolean =>
  a === b || (!Number.isFinite(a ?? NaN) && !Number.isFinite(b ?? NaN));

/** The sheet rows (ascending) behind the drawn points of stack panel `panel` inside `pick`, or the reason it cannot
 *  name them. `sheet` is the whole sheet and `range` the plot's row window (as `stackDataset` applies them). */
export function stackBoxRows(
  panel: PlotPayload,
  sheet: Dataset,
  range: RowRange | null | undefined,
  xKey: number | null,
  pick: PanelBoxPick,
): number[] | string {
  // The rows the stack drew: a window that does not fit the sheet is not applied (every analysis row), as stackDataset does.
  const view = rangedAnalysisView(sheet, range).data ? rangedAnalysisView(sheet, range) : rangedAnalysisView(sheet, null);
  const data = view.data;
  const xs = panel.data[0] as ArrayLike<number | null>;
  const ys = panel.data[1] as ArrayLike<number | null> | undefined;
  if (!data || !ys || xs.length !== data.time.length || ys.length !== xs.length) return STACK_UNTRACEABLE;
  const n = xs.length;
  for (let j = 0; j < n; j++) {
    if (!same(xs[j], xKey === null ? data.time[j] : data.values[j]?.[xKey])) return STACK_UNTRACEABLE;
  }
  // The channel this panel was cut from: the column that equals it everywhere (identical columns select identical rows).
  let channel = -1;
  for (let c = 0; c < data.labels.length && channel < 0; c++) {
    let all = true;
    for (let j = 0; j < n && all; j++) all = same(ys[j], data.values[j]?.[c]);
    if (all) channel = c;
  }
  if (channel < 0) return STACK_UNTRACEABLE;
  const cols = [xs, ys] as (number | null)[][];
  const hit = pick.y
    ? rowsInBox(cols, panel.series.slice(0, 1), 1, { x0: pick.x0, x1: pick.x1, y: pick.y })
    : rowsInRange(cols[0], pick.x0, pick.x1);
  return [...new Set(hit.map((j) => view.rowIds?.[j] ?? j))].sort((a, b) => a - b);
}
