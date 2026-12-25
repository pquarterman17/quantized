// The arrows of an XYXY vector curve on an overlay (F-1676). On the plain path its style names the two END columns of the sheet
// (`originFigureSelection.arrowsOver`). An overlay holds one column per curve, so the end columns ride in the curve's own block,
// after the layer's curves, and are listed in `origin_overlay_ends`: `overlayErrorState` hides them like the error columns. Without
// them a vector curve drew as a line through the arrows' tails (the flow pages of tilapia, whose map layer has two functions).
//
// Only the page's main layer: a right, top or hosted layer is moved to another scale, and its ends would have to move with it.
//
// LAZY: only `lib/originOverlayFigure` imports this.

import { arrowsOver } from "./originFigureSelection";
import type { OverlayBound } from "./originOverlay";
import type { OriginFigure } from "./types";

/** Add the end columns of every vector curve of `figure` to `bound` and name them in its style; the overlay columns added. */
export function bindVectorEnds(figure: OriginFigure, bound: OverlayBound[], cols: Map<number, number>): number[] {
  const added: number[] = [];
  figure.curves?.forEach((c, i) => {
    const b = bound[cols.get(i) ?? -1];
    if (!c.vector || !b) return;
    const names = (b.ds.data.metadata?.origin_column_names as unknown[] | undefined)?.map(String) ?? [];
    const ends = [c.vector.x2, c.vector.y2].map((l) => names.indexOf(l));
    if (ends.some((ch) => ch < 0)) return; // an end column that is not a value column: no arrow is guessed
    const at = bound.length;
    for (const ch of ends) bound.push({ ds: b.ds, xCh: b.xCh, ...(b.xText ? { xText: b.xText } : {}), yCh: ch, label: b.ds.data.labels[ch] || String(names[ch]), unit: b.ds.data.units[ch] ?? "", style: null, designation: "Y", legendLabel: "" });
    b.style = { ...(b.style ?? {}), ...arrowsOver(c, at, at + 1) };
    added.push(at, at + 1);
  });
  return added;
}
