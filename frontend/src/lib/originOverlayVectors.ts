// The arrows of an XYXY vector curve on an overlay (F-1676). On the plain path its style names the two END columns of the sheet
// (`originFigureSelection.arrowsOver`). An overlay holds one column per curve, so the end columns ride in the curve's own block,
// after the layer's curves, and are listed in `origin_overlay_ends`: `overlayErrorState` hides them like the error columns. Without
// them a vector curve drew as a line through the arrows' tails (the flow pages of tilapia, whose map layer has two functions).
//
// Only the page's main layer: a right, top or hosted layer is moved to another scale, and its ends would have to move with it.
//
// Leaf: `lib/originOverlayFigure` and `lib/originFigureSelection` import this; it imports neither.

import type { OverlayBound } from "./originOverlay";
import type { SeriesStyle } from "./seriesStyleTypes";
import type { OriginCurve, OriginFigure } from "./types";

/** The arrows of an XYXY vector curve over its end columns `x2` and `y2` (channels), as a style (item 55). */
export function arrowsOver(curve: OriginCurve, x2: number, y2: number): SeriesStyle {
  const w = curve.lineWidth;
  return { vectors: { form: "xyxy", x2, y2, ...(curve.vector?.open ? { open: true } : {}), ...(typeof w === "number" && w >= 0.25 && w <= 20 ? { width: w } : {}) } };
}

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
