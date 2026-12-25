// A reference line on the frame (`RefLine.edge`, an Origin axis begin / end line): where it stands on the canvas. "from" is the
// left or bottom edge of the plot box and "to" the right or top one, as Origin's axis begin and end are, so a zoom, a typed range,
// Show all data or a reversed axis leave it there. The export's twin is `calc/figure_refline_look.draw_edge_line`.

import type uPlot from "uplot";

type Edge = "from" | "to";

/** The px of that edge of `box`: `vertical` for an axis that runs up the side. */
export const edgePx = (box: { left: number; top: number; width: number; height: number }, vertical: boolean, edge: Edge): number =>
  vertical ? box.top + (edge === "from" ? box.height : 0) : box.left + (edge === "from" ? 0 : box.width);

/** The limit the scale shows at that edge (the label's number); 0 while the scale has none. */
export function edgeValue(sc: uPlot.Scale | undefined, edge: Edge): number {
  const v = (edge === "from") === (sc?.dir !== -1) ? sc?.min : sc?.max;
  return v != null && Number.isFinite(v) ? v : 0;
}

/** What every list, popup and field calls a frame-edge line ("X axis end"); "" for a line at a value. */
export const edgeName = (line: { axis: string; edge?: Edge }): string =>
  line.edge ? `${line.axis.toUpperCase()} axis ${line.edge === "from" ? "start" : "end"}` : "";
