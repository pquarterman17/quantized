// What a double-click inside the plot area does (gap audit 2 #8): on a curve
// it opens that curve's Plot Details (Origin's habit: double-click whatever
// you want to format); on empty plot area it re-fits the view, which is what
// uPlot's own double-click did before. Loaded on demand from
// `usePlotStageActions`, which holds the click back from uPlot until this
// decides. Double-clicking an AXIS is not routed here: it still opens the Axis
// dialog (`AxisDropZones`).

import type uPlot from "uplot";

import { shadeAt } from "../../lib/regionShadeHit";
import type { RegionShade } from "../../lib/types";
import { openFigureDialog } from "../../store/figureDialogs";
import { CURVE_PICK_PX, nearestCurve } from "./plotPick";

/** A double-click picks a curve EXACTLY as a single click does (`plotPick.nearestCurve`, the one hit test: 2-D distance
 *  to the drawn segments, within `CURVE_PICK_PX`). It used to probe the curves' heights at the nearest data row, so a
 *  click on the line BETWEEN two markers missed a steep segment, selected nothing and re-fitted the view (pass 30 U1). */
export function plotDoubleClick(
  u: uPlot,
  clientX: number,
  clientY: number,
  plotted: readonly number[],
  resetView: () => void,
  shades: readonly RegionShade[] = [],
): void {
  const o = u.over.getBoundingClientRect();
  const i = nearestCurve(u, [clientX - o.left, clientY - o.top], plotted.length, CURVE_PICK_PX);
  if (i != null) return openFigureDialog({ kind: "plotDetails", channel: plotted[i] });
  // No curve under the pointer: a shaded region there opens its popup (a curve, a note, a shape, a line, the legend and the axes
  // all took the click before this point, so the shade only ever gets what nothing narrower claims). A turned plot keeps its view reset.
  const shade = u.scales.x?.ori === 1 ? null : shadeAt(u, shades, { x: clientX - o.left, y: clientY - o.top }, { left: 0, top: 0, width: o.width, height: o.height });
  if (shade) openFigureDialog({ kind: "regionShade", id: shade.id });
  else resetView();
}
