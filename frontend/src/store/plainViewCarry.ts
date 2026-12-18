// A plain dataset's graph becoming a LIVE graph (store/layerContentsApply.ts, lib/plotSelectedTogetherRun.ts landGraph):
// the window rebinds to a new dataset, and `addDataset` resets everything in the view that describes the OLD dataset's
// channels (Y2, Y3+, typed legend names) and its titles. A curve dropped on a graph must not change how the curves
// already there are drawn, so the view is read before the landing and its per-curve roles are re-keyed onto the live
// graph's columns afterwards (curve i of the live graph is column i).

import { linkedGraphYTitle } from "../lib/linkedCurves";
import type { PlotView } from "../lib/plotview";
import type { LinkedCurve } from "../lib/types";
import { useApp } from "./useApp";

/** What the plain graph's view says about its curves and axes, taken before the landing. */
export type PlainViewSnapshot = Pick<PlotView, "y2Keys" | "y2Scale" | "y2AxisLabel" | "y2Step" | "yAxes" | "yAxisOf" | "yScale" | "xScale" | "xAxisLabel" | "yAxisLabel" | "xReversed" | "seriesLabels">;

export function capturePlainView(): PlainViewSnapshot {
  const s = useApp.getState();
  return {
    y2Keys: s.y2Keys, y2Scale: s.y2Scale, y2AxisLabel: s.y2AxisLabel, y2Step: s.y2Step, yAxes: s.yAxes, yAxisOf: s.yAxisOf,
    yScale: s.yScale, xScale: s.xScale, xAxisLabel: s.xAxisLabel, yAxisLabel: s.yAxisLabel, xReversed: s.xReversed, seriesLabels: s.seriesLabels,
  };
}

/** Re-apply `snap` to the focused window's (just landed) live graph. `from[i]` = the old plain channel curve i was, null for a new curve. */
export function carryPlainView(snap: PlainViewSnapshot, from: readonly (number | null)[], curves: readonly LinkedCurve[]): void {
  const at = (old: number) => from.indexOf(old);
  const y2 = (snap.y2Keys ?? []).map(at).filter((i) => i >= 0);
  const yAxisOf: Record<number, number> = {};
  for (const [old, axis] of Object.entries(snap.yAxisOf)) {
    const i = at(Number(old));
    if (i >= 0) yAxisOf[i] = axis;
  }
  const labels: Record<number, string> = {};
  for (const [old, text] of Object.entries(snap.seriesLabels)) {
    const i = at(Number(old));
    if (i >= 0) labels[i] = text;
  }
  const hasY3 = Object.keys(yAxisOf).length > 0;
  useApp.setState((s) => {
    const y2Keys = y2.length > 0 ? y2 : null;
    return {
      y2Keys,
      ...(y2Keys ? { y2Scale: snap.y2Scale, y2AxisLabel: snap.y2AxisLabel, y2Step: snap.y2Step } : {}),
      yAxes: hasY3 ? snap.yAxes : [],
      yAxisOf,
      seriesLabels: labels,
      yScale: snap.yScale,
      xScale: snap.xScale,
      xReversed: snap.xReversed,
      xAxisLabel: snap.xAxisLabel,
      // A typed left title stays; the auto one names the left curves only (landGraph titled it over every curve).
      yAxisLabel: snap.yAxisLabel !== "" ? snap.yAxisLabel : linkedGraphYTitle(curves, s.datasets, y2Keys),
    };
  });
}
