// The Select rows box on ONE panel of a page of panels drawn from their own sheets (ROW_RANGE_CONTRACT 3.6, item 31). A
// spatial panel is fetched over its OWN sheet, cut to its window (`panelRowRanges.windowSpatialSheets`), with every row kept:
// excluded and filtered rows are NULLED in the series, never removed, so panel point j is row j of the cut sheet (or
// `rowIds[j]` when the payload is server-decimated), and its worksheet row is `offset + that`. That holds only while the
// payload IS the sheet, so it is VERIFIED, point by point, against the sheet's own X and the channel each series was cut
// from, and refused otherwise (a log axis that dropped a non-positive point, a stale arrangement). Never guessed.
// Pure; loaded on demand from Stage/usePanelBoxSelect.ts.

import type { PanelBoxPick } from "./panelBoxRows";
import type { PlotPayload } from "./plotdata";
import { rowsInBox, rowsInRange } from "./plotPointMask";
import { droppedRows } from "./rowstate";
import type { Dataset } from "./types";

export const SPATIAL_UNTRACEABLE =
  "this panel's points are not its sheet's rows one-to-one (a log axis dropped a point, or the arrangement is stale). Select in the worksheet";

const same = (a: number | null | undefined, b: number | null | undefined): boolean =>
  a === b || (!Number.isFinite(a ?? NaN) && !Number.isFinite(b ?? NaN));

/** The worksheet rows (ascending) behind the drawn, non-excluded points of a spatial panel inside `pick`, or why they cannot
 *  be named. `view` is the sheet the panel drew (cut to its window), `offset` the window's first row (0 = no window), and
 *  `plotted` the channels its series were fetched for, in order. A box matches the Y of any shown series on that series' own axis (`y` primary, `y2` for a y2 overlay series); a band matches the
 *  X alone. A greyed companion series (an excluded point drawn muted) is never matched, so a greyed row is never selected. */
export function spatialBoxRows(panel: PlotPayload, view: Dataset, offset: number, plotted: readonly number[], xKey: number | null, pick: PanelBoxPick): number[] | string {
  const { data } = view;
  const xs = panel.data[0] as ArrayLike<number | null>;
  const n = xs.length;
  const ids = panel.rowIds;
  const reduced = !!ids || !!panel.decimated || !!panel.window;
  if (reduced ? !ids || ids.length !== n : n !== data.time.length) return SPATIAL_UNTRACEABLE;
  const k = plotted.length;
  if (panel.series.length !== k && panel.series.length !== 2 * k) return SPATIAL_UNTRACEABLE; // k series, or k plus the greyed companions
  const dropped = droppedRows(view);
  const at = (j: number): number => (ids ? ids[j] : j);
  for (let j = 0; j < n; j++) {
    const r = at(j);
    if (!Number.isInteger(r) || r < 0 || r >= data.time.length) return SPATIAL_UNTRACEABLE;
    if (!same(xs[j], xKey === null ? data.time[r] : data.values[r]?.[xKey])) return SPATIAL_UNTRACEABLE;
    for (let s = 0; s < k; s++) {
      const y = (panel.data[s + 1] as ArrayLike<number | null> | undefined)?.[j];
      if (dropped.has(r) ? y != null : !same(y, data.values[r]?.[plotted[s]])) return SPATIAL_UNTRACEABLE;
    }
  }
  const cols = [xs, ...panel.series.slice(0, k).map((_s, s) => panel.data[s + 1])] as (number | null)[][];
  const hit = pick.y || pick.y2 ? rowsInBox(cols, panel.series.slice(0, k), k, pick) : rowsInRange(cols[0], pick.x0, pick.x1);
  return [...new Set(hit.map(at).filter((r) => !dropped.has(r)).map((r) => offset + r))].sort((a, b) => a - b);
}
