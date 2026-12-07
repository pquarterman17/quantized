// Stamps the page's axis settings (`lib/statAxisView`, read from the window's `PlotView` fields) onto the settled draws,
// flat and faceted: the ONE object the canvas painters and the export both read (`StatDrawData.axes`; the export's
// `stat_axes` is built from the same stamp, `statAxesWire`). Nothing is kept in the stage's own state; a plot with no
// setting gets its draws back untouched, so it draws and exports as it always did.

import { useMemo } from "react";

import { statAxisView, type StatAxisFields, type StatAxisView } from "../../lib/statAxisView";
import type { StatMode } from "../../lib/statstage";
import type { StatDrawData } from "./statRender";
import type { LogStamp } from "./useLogMask";
import type { FacetDraw } from "./useStatStageCompute";

/** `draw` with `axes` on it. A typed range on an axis wins over the window an Origin page had decoded (`withValueRange`). */
export function stampAxes<T extends StatDrawData | null>(draw: T, axes: StatAxisView | null, log?: LogStamp): T {
  if (!draw || !axes) return draw;
  const logged = log?.refused ? { logRefused: log.refused } : log?.dropped ? { logDropped: log.dropped } : {};
  if (log?.refused) axes = { ...axes, x: { ...axes.x, scale: "linear" }, y: { ...axes.y, scale: "linear" } }; // drawn linear, and the note says why
  const typed = (r: "x" | "y") => axes[r].lim !== null;
  let view = "view" in draw ? draw.view : undefined;
  if (view && (typed("x") || typed("y"))) {
    view = { ...view, ...(typed("x") ? { x: undefined } : {}), ...(typed("y") ? { y: undefined } : {}) };
    if (!view.x && !view.y) view = undefined;
  }
  // a Pareto chart captions its category axis from the draw's own `groupLabel`
  const pareto = draw.mode === "pareto" && axes.x.title ? { groupLabel: axes.x.title } : {};
  return { ...draw, ...pareto, ...logged, ...("view" in draw ? { view } : {}), axes };
}

/** The settled draws of the stage with the page's axis settings on them. */
export function useAxisStamp(
  draw: StatDrawData | null,
  drawFacets: FacetDraw[] | null,
  mode: StatMode,
  fields: StatAxisFields | null | undefined,
  log?: LogStamp,
): { draw: StatDrawData | null; drawFacets: FacetDraw[] | null } {
  const axes = useMemo(() => (fields ? statAxisView(fields, mode, log?.turned) : null), [fields, mode, log?.turned]);
  return useMemo(
    () => ({
      draw: stampAxes(draw, axes, log),
      drawFacets: axes && drawFacets ? drawFacets.map((f) => ({ ...f, draw: stampAxes(f.draw, axes, log) })) : drawFacets,
    }),
    [draw, drawFacets, axes, log],
  );
}
