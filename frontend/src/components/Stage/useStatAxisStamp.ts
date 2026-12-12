// Stamps the page's axis settings (`lib/statAxisView`, read from the window's `PlotView` fields) onto the settled draws,
// flat and faceted: the ONE object the canvas painters and the export both read (`StatDrawData.axes`; the export's
// `stat_axes` is built from the same stamp, `statAxesWire`). Nothing is kept in the stage's own state; a plot with no
// setting gets its draws back untouched, so it draws and exports as it always did.

import { useMemo } from "react";

import type { FacetSlice } from "../../lib/facet";
import type { Dist2Extra } from "../../lib/statDist2Extra";
import { rightGroupIdx, type RightAxisPicks } from "../../lib/statRightAxis";
import { statAxisView, type StatAxisFields, type StatAxisView } from "../../lib/statAxisView";
import { resolveGroups, type StatMode } from "../../lib/statstage";
import type { StatDrawData } from "./statRender";
import type { LogStamp } from "./useLogMask";
import type { FacetDraw } from "./useStatStageCompute";
import { withRightAxis } from "./statRightSpace";

/** The groups on a right-hand Y axis (F-975): their indices in the draw and the picks that span it. Only the one-box-per-column layout (no
 *  "group by") and only a box or violin plot has one. A facet grid (F-985) assigns the same columns in every panel: `facets` holds each
 *  panel's group indices by its label (a panel's own span is autoscaled over its right-hand columns unless the picks type one). */
export interface RightAxisSpec {
  idx: number[];
  picks: RightAxisPicks;
  facets?: Record<string, number[]>;
}

/** `extra`'s right-axis picks as the spec of the plot they apply to, or null (memoised on the picks, not on the groups' values).
 *  `slices`: the facet panels' data when the plot is a facet grid (null: flat). */
export function useRightAxisSpec(
  mode: StatMode, grouped: boolean, slices: readonly FacetSlice[] | null, plotted: readonly number[], valueCol: number, groups: readonly { values: readonly number[] }[], extra: Dist2Extra,
): RightAxisSpec | null {
  const { rightCols, rightRange, rightStep, rightTitle } = extra;
  return useMemo(() => {
    if ((mode !== "box" && mode !== "violin") || grouped || !rightCols?.length) return null;
    const cols = plotted.length ? plotted : [valueCol];
    const picks = { rightCols, rightRange, rightStep, rightTitle };
    if (slices) {
      const facets: Record<string, number[]> = {};
      for (const s of slices) {
        const idx = rightGroupIdx(resolveGroups(s.data, null, valueCol, plotted, null), cols, rightCols);
        if (idx.length) facets[s.label] = idx;
      }
      return Object.keys(facets).length ? { idx: [], picks, facets } : null;
    }
    const idx = rightGroupIdx(groups, cols, rightCols);
    return idx.length ? { idx, picks } : null;
  }, [mode, grouped, slices, plotted, valueCol, groups, rightCols, rightRange, rightStep, rightTitle]);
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

/** One facet panel with the page's axes and, when the plot has them, its own right-hand Y axis (each panel maps its right groups onto its own left span). */
function facetDraw(f: FacetDraw, axes: StatAxisView | null, log: LogStamp | undefined, right: RightAxisSpec | null | undefined): FacetDraw {
  const stamped = stampAxes(f.draw, axes, log);
  const idx = right?.facets?.[f.label];
  return { ...f, draw: (idx && withRightAxis(stamped, idx, right?.picks)) || stamped };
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
      drawFacets: drawFacets && (axes || right?.facets) ? drawFacets.map((f) => facetDraw(f, axes, log, right)) : drawFacets,
    }),
    [draw, drawFacets, axes, log, right],
  );
}
