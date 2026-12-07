// The Radar popup's one write: `PlotView.chart` (lib/chartView.ts) and the plot's grid switch, as one undo entry. Kept out of the
// components so they never call `useApp.getState()`. LAZY: imported only by the Radar popup.

import type { RadarOptions } from "../lib/radarOptions";
import { asOneEditStep } from "./undoStep";
import { useApp } from "./useApp";

/** Save the radar options (kind included, so the chart stays a radar chart) and `showGrid` as one undo entry. */
export function commitRadarOptions(options: RadarOptions, showGrid: boolean): void {
  asOneEditStep(useApp.getState, "radar options", () => {
    useApp.getState().recordHistory("radar options");
    useApp.setState({ chart: { kind: "radar", ...options }, showGrid });
  });
}
