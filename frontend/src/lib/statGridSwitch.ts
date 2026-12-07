// The plot-wide "Grid lines" switch of the Axes card on a statistics plot.
//
// An X-Y plot draws its grid from the page's `showGrid`, which starts ON. A statistics plot has always drawn none, and a
// plot nobody touched must stay as it was drawn, so the switch does not read `showGrid` there: it writes the major grid of
// the two axes (the Axis popup's "Grid lines" field, the one setting the canvas and the export both already draw) and
// shows whether either axis has one. A group axis has no grid lines (the popup greys the field), so only a numeric axis
// shows them.

import type { AxisFormat } from "./types";

/** True when either axis of the plot has major grid lines of its own. */
export const statGridOn = (xFmt: AxisFormat, yFmt: AxisFormat): boolean => !!(xFmt.grid?.major || yFmt.grid?.major);

/** `fmt` with its major grid lines on or off; the minor grid, colour and dash the popup set are kept, and an axis left with
 *  no grid at all goes back to following the page (no `grid`). */
export function withStatGrid(fmt: AxisFormat, on: boolean): AxisFormat {
  if (on) return { ...fmt, grid: { ...fmt.grid, major: true, minor: fmt.grid?.minor ?? false } };
  if (!fmt.grid) return fmt;
  if (fmt.grid.minor) return { ...fmt, grid: { ...fmt.grid, major: false } };
  const { grid: _grid, ...rest } = fmt;
  return rest;
}

/** The plot's grid state as the user sees it: a statistics plot's axes, any other plot's page `showGrid`. Read by every
 *  "Grid lines" control (the Axes card, the Plot menu tick), so they cannot disagree. */
export interface PlotGridState { statMode: boolean; polarMode: boolean; showGrid: boolean; xFmt: AxisFormat; yFmt: AxisFormat }
export const isStatGrid = (s: PlotGridState): boolean => s.statMode && !s.polarMode;
export const plotGridOn = (s: PlotGridState): boolean => (isStatGrid(s) ? statGridOn(s.xFmt, s.yFmt) : s.showGrid);

/** The state change that turns the plot's grid `on`, for the plot kind `s` is. */
export function gridSwitchPatch(s: PlotGridState, on: boolean): Partial<PlotGridState> {
  return isStatGrid(s) ? { xFmt: withStatGrid(s.xFmt, on), yFmt: withStatGrid(s.yFmt, on) } : { showGrid: on };
}
