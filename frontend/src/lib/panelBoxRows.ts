// The Select rows box on ONE panel of a multi-panel layout (a facet grid, an x-break row). The box is drawn inside a
// panel and read in that panel's own data coordinates, so it selects only that panel's points: a facet level's rows,
// or a break segment's. The picked rows are SHEET rows (lib/panelSheetRows.ts), written through the row-state model
// as the single plot's box is. Pure; loaded on demand from Stage/usePanelBoxSelect.ts.
//
// A drag that starts in one panel ends in it: uPlot clamps the dragged box to the panel it started in, so a drag that
// leaves it is clipped there and never reaches a neighbour.

import type { BreakPanel, FacetPanel } from "./facet";
import { encodedPanelSheetRows } from "./encodedPanelRows";
import { panelSheetRows } from "./panelSheetRows";
import { rowsInBox, rowsInRange } from "./plotPointMask";
import { droppedRows } from "./rowstate";
import type { Dataset } from "./types";

/** A drag inside one panel: its x band and, for a box, the y edges (unordered) on the primary axis and, on a panel that
 *  draws a y2 overlay, on the secondary axis (read from the panel's own `y2` scale). */
export interface PanelBoxPick {
  x0: number;
  x1: number;
  y?: [number, number];
  y2?: [number, number];
}

export const PANEL_MISALIGNED =
  "this panel's points do not line up with the sheet's rows (a stale arrangement)";
export const PANEL_SPLIT_UNTRACEABLE =
  "this split panel's points cannot be traced exactly to the sheet's rows (it greys an excluded row, or the arrangement is stale)";

/** The sheet rows (ascending) behind the drawn points of `panel` inside `pick`: its X in the band and, for a box,
 *  the Y of any shown series inside the edges. `hidden` lists hidden channels (their points are not drawn). A string
 *  when the panel cannot name its rows exactly. */
export function panelBoxRows(
  panel: Pick<FacetPanel, "payload" | "rows" | "channels" | "full" | "rowIds"> | Pick<BreakPanel, "payload" | "rows" | "channels">,
  view: Dataset,
  xKey: number | null,
  offset: number,
  pick: PanelBoxPick,
  hidden: readonly number[] = [],
): number[] | string {
  const split = "rowIds" in panel && panel.rowIds;
  const sheet = split ? encodedPanelSheetRows(panel, view, xKey, offset) : panelSheetRows({ full: undefined, ...panel }, view, xKey, offset);
  if (!sheet) return split ? PANEL_SPLIT_UNTRACEABLE : PANEL_MISALIGNED;
  const { series, data } = panel.payload;
  // A greyed split panel's muted companions follow its `channels` (lib/encodedPanelRows.ts): never selectable.
  const shown = series.flatMap((_s, i) => (hidden.includes(panel.channels[i]) || (split && i >= panel.channels.length) ? [] : [i]));
  const cols = [data[0] ?? [], ...shown.map((i) => data[i + 1] ?? [])] as (number | null)[][];
  const hit = pick.y || pick.y2
    ? rowsInBox(cols, shown.map((i) => series[i]), shown.length, pick)
    : rowsInRange(cols[0], pick.x0, pick.x1);
  const out = split ? droppedRows(view) : undefined; // a greyed panel's excluded points are drawn but not selectable
  const kept = split && out && out.size > 0 ? hit.filter((j) => !out.has(split[j])) : hit;
  return [...new Set(kept.map((j) => sheet[j]))].sort((a, b) => a - b);
}
