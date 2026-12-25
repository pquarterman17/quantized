// A small PlotPayload for a workshop's result plot: named columns against one x,
// sorted by x (uPlot needs an ascending x; a point cloud's order carries nothing).

import type { PlotPayload } from "../../../lib/plotdata";

export interface XYColumn {
  label: string;
  values: readonly (number | null)[];
  kind?: "line" | "points";
}

export function xyPayload(
  x: readonly number[],
  columns: readonly XYColumn[],
  xLabel: string,
  xUnit: string,
  yUnit: string,
): PlotPayload {
  const order = x.map((_, i) => i).filter((i) => Number.isFinite(x[i])).sort((a, b) => x[a]! - x[b]!);
  return {
    data: [
      order.map((i) => x[i]!),
      ...columns.map((c) => order.map((i) => {
        const v = c.values[i];
        return v != null && Number.isFinite(v) ? v : null;
      })),
    ],
    series: columns.map((c) => ({ label: c.label, unit: yUnit, ...(c.kind ? { kind: c.kind } : {}) })),
    xLabel,
    xUnit,
  };
}
