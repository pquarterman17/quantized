// Stamps the page's axis settings (`lib/statAxisView`, read from the window's `PlotView` fields) onto the settled draws,
// flat and faceted: the ONE object the canvas painters and the export both read (`StatDrawData.axes`; the export's
// `stat_axes` is built from the same stamp, `statAxesWire`). Nothing is kept in the stage's own state; a plot with no
// setting gets its draws back untouched, so it draws and exports as it always did.

import { useMemo } from "react";

import type { Dist2Extra } from "../../lib/statDist2Extra";
import { rightGroupIdx, type RightAxisPicks } from "../../lib/statRightAxis";
import { statAxisView, type StatAxisFields, type StatAxisView } from "../../lib/statAxisView";
import type { StatMode } from "../../lib/statstage";
import type { StatDrawData } from "./statRender";
import type { LogStamp } from "./useLogMask";
import type { FacetDraw } from "./useStatStageCompute";
import { withRightAxis } from "./statRightSpace";

/** The groups on a right-hand Y axis (F-967): their indices in the draw and the picks that span it. Only the one-box-per-column layout (no
 *  "group by"), flat (a facet grid has panels of its own) and only a box or violin plot has one. */
export interface RightAxisSpec {
  idx: number[];
  picks: RightAxisPicks;
}

/** `extra`'s right-axis picks as the spec of the plot they apply to, or null (memoised on the picks, not on the groups' values). */
export function useRightAxisSpec(
  mode: StatMode, grouped: boolean, faceted: boolean, plotted: readonly number[], valueCol: number, groups: readonly { values: readonly number[] }[], extra: Dist2Extra,
): RightAxisSpec | null {
  const { rightCols, rightRange, rightStep, rightTitle } = extra;
  return useMemo(() => {
    if ((mode !== "box" && mode !== "violin") || grouped || faceted || !rightCols?.length) return null;
    const idx = rightGroupIdx(groups, plotted.length ? plotted : [valueCol], rightCols);
    return idx.length ? { idx, picks: { rightCols, rightRange, rightStep, rightTitle } } : null;
  }, [mode, grouped, faceted, plotted, valueCol, groups, rightCols, rightRange, rightStep, rightTitle]);
}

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
  right?: RightAxisSpec | null,
): { draw: StatDrawData | null; drawFacets: FacetDraw[] | null } {
  const axes = useMemo(() => (fields ? statAxisView(fields, mode, log?.turned) : null), [fields, mode, log?.turned]);
  return useMemo(
    () => ({
      draw: right ? withRightAxis(stampAxes(draw, axes, log), right.idx, right.picks) : stampAxes(draw, axes, log),
      drawFacets: axes && drawFacets ? drawFacets.map((f) => ({ ...f, draw: stampAxes(f.draw, axes, log) })) : drawFacets,
    }),
    [draw, drawFacets, axes, log, right],
  );
}
