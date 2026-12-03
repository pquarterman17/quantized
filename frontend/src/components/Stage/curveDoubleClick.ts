// What a double-click inside the plot area does (gap audit 2 #8): on a curve
// it opens that curve's Plot Details (Origin's habit: double-click whatever
// you want to format); on empty plot area it re-fits the view, which is what
// uPlot's own double-click did before. Loaded on demand from
// `usePlotStageActions`, which holds the click back from uPlot until this
// decides. Double-clicking an AXIS is not routed here: it still opens the Axis
// dialog (`AxisDropZones`).

import type uPlot from "uplot";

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
): void {
  const o = u.over.getBoundingClientRect();
  const i = nearestCurve(u, [clientX - o.left, clientY - o.top], plotted.length, CURVE_PICK_PX);
  if (i != null) openFigureDialog({ kind: "plotDetails", channel: plotted[i] });
  else resetView();
}
