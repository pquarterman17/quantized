// The EAGER half of Origin-style multiple Y axes (gap audit 4 G11): the
// saved model, its file-boundary validation and the scale naming -- what a
// plain plot and a .dwk load need. The derivation the canvas and export
// share lives in lib/multiY.ts (module doc there), loaded once a view has
// a Y3+ axis (components/Stage/useMultiY.ts).

import type { AxisFormat } from "./axisFormat";
import type { AxisScale } from "./types";

export interface ExtraYAxis {
  /** Fixed range, or null = autoscale to this axis' own series. */
  lim: [number, number] | null;
  /** null = inherit Y1's scale (the Y2 rule). */
  scale: AxisScale | null;
  step: number | null;
  /** null = inherit Y1's number format (the Y2 rule). */
  fmt: AxisFormat | null;
  /** "" = derive from the axis' series (one series: its legend name). */
  label: string;
  /** "#rrggbb" for the axis line, ticks, tick labels and title; null = ink. */
  color: string | null;
}

/** The uPlot scale key of payload axis `axis` (0 = Y1 "y", 1 = "y2", 2 = "y3"). */
export const yScaleKey = (axis: number | undefined): string => (axis ? `y${axis + 1}` : "y");

