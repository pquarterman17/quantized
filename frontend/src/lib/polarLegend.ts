// A polar plot's legend rows: the SAME list the screen's legend (`PlotLegend`) and the export's (`polarLegendWire`) are built from.
// One row per drawn curve, in the order of the plot's columns (`polarChannels`), named "label (unit)" until renamed. Lazy: imported by
// the polar stage and the export builder only.

import { polarChannels } from "./polar";
import type { PlotSeriesSpec } from "./plotdata";
import type { PlotView } from "./plotview";
import type { Dataset, SeriesStyle } from "./types";

export interface PolarLegendRows {
  series: PlotSeriesSpec[];
  /** The Series style of each row (the swatch is drawn from it), 1:1 with `series`. */
  styleList: (SeriesStyle | undefined)[];
  /** The dataset channel of each row. */
  plotted: number[];
  /** Nothing is hidden on a polar plot: it draws every curve. */
  hidden: boolean[];
}

/** The rows of `dataset`'s polar legend, or null while there is no dataset. */
export function polarLegendRows(dataset: Dataset | null, yKeys: number[] | null, seriesStyles: Record<number, SeriesStyle>): PolarLegendRows | null {
  if (!dataset) return null;
  const { labels, units } = dataset.data;
  const plotted = polarChannels(yKeys, labels.length);
  return {
    series: plotted.map((ch) => ({ label: labels[ch] ?? `Series ${ch + 1}`, unit: units[ch] ?? "" })),
    styleList: plotted.map((ch) => seriesStyles[ch]),
    plotted,
    hidden: plotted.map(() => false),
  };
}

/** What the legend's placement and title read from a view: `PlotView.showLegend` and the rest. */
export type PolarLegendView = Pick<PlotView, "showLegend" | "legendPos" | "legendXY" | "legendFrameXY" | "legendTitle" | "legendFont" | "legendLook">;
