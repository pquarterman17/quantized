// `PlotView.chart`: the chart drawn in place of the plain polar plot while `polarMode` is on: the radar chart (a spoke per worksheet
// row, a polygon per column; lib/radarOptions.ts) or the Smith chart (the reflection coefficient of two columns; lib/smithOptions.ts). The kind is always saved with it, so its presence IS the mode.
// A file holding one is written one rung above v0.46.0 (workspaceRungSets.ts NEW_SINCE_V046RC3): that release would draw the same
// sheet as an angle-against-radius polar plot, which is a different statement about the data.

import type { RadarOptions } from "./radarOptions";
import type { SmithOptions } from "./smithOptions";

export type ChartView = ({ kind: "radar" } & RadarOptions) | ({ kind: "smith" } & SmithOptions);

/** The saved chart as a value of this type, or undefined (not an object, or a kind this build does not know). The options of the
 *  kind are validated where they are read (`readRadarOptions`), so the stored object is kept as it was saved. */
export function readChartView(raw: unknown): ChartView | undefined {
  if (typeof raw !== "object" || raw === null || Array.isArray(raw)) return undefined;
  const kind = (raw as { kind?: unknown }).kind;
  return kind === "radar" || kind === "smith" ? (raw as ChartView) : undefined;
}
