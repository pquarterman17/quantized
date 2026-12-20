// A technique's default log X axis (lib/techniqueDefaults.ts: small-angle I(Q))
// is only a default for data a log axis can show. A USANS rocking curve has
// Q <= 0 points; opening that on log X drew an empty plot with no x ticks. The
// guard keeps the axis linear for such data and leaves every other default alone.

import type { PlotView } from "./plotview";
import type { Dataset } from "./types";

/** Whether every X value of `dataset` (its `time`, or channel `xKey`) is a finite number above zero. */
export function xAllPositive(dataset: Dataset, xKey: number | null | undefined): boolean {
  const { time, values } = dataset.data;
  if (xKey == null) return time.every((v) => v > 0);
  return values.every((row) => row[xKey]! > 0);
}

/** `view` with a log X scale turned back to linear when the X data has a value a log axis cannot place. */
export function guardLogX(view: Partial<PlotView>, dataset: Dataset | undefined): Partial<PlotView> {
  if (view.xScale !== "log" || !dataset || xAllPositive(dataset, view.xKey)) return view;
  return { ...view, xScale: "linear" };
}
