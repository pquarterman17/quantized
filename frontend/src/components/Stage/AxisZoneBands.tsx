// The three edge bands a column drag shows over a plot (bottom = X, left = Y, right = Y2; a turned plot swaps them),
// the band under the pointer lit. One markup for the focused stage (AxisDropZones) and every other visible plot tile
// (docked: workshops/windowlayout/useDockedGraphDrop; floating: windows/PlotWindowFrame), so a column dropped on any
// tile picks its axis the same way.

import { resolveAxisZone, type AxisZone } from "../../lib/dragaxis";
import type { PlotView } from "../../lib/plotview";
import { isTurned } from "../../lib/uplotOrient";

export function AxisZoneBands({ zone, turned }: { zone: AxisZone | null; turned: boolean }) {
  return (
    <div className="qzk-axis-drop-zones" aria-hidden="true">
      <div className={`qzk-axis-zone x${zone === (turned ? "y" : "x") ? " active" : ""}`} />
      <div className={`qzk-axis-zone y${zone === (turned ? "x" : "y") ? " active" : ""}`} />
      <div className={`qzk-axis-zone y2${turned ? " top" : ""}${zone === "y2" ? " active" : ""}`} />
    </div>
  );
}

/** Whether a window's own view is a turned plot (its bands sit on the turned axes). */
export const viewTurned = (v: Pick<PlotView, "seriesStyles" | "exchangeXY">): boolean => isTurned(Object.values(v.seriesStyles), v.exchangeXY);

/** The band the pointer of `e` is over on `body` (the tile's plot body), null in the middle. */
export function bandAt(e: { clientX: number; clientY: number }, body: Element, turned: boolean): AxisZone | null {
  const r = body.getBoundingClientRect();
  return resolveAxisZone({ width: r.width, height: r.height }, { x: e.clientX - r.left, y: e.clientY - r.top }, turned);
}
