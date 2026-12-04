// The legend swatch of a coloured curve (wave 53): no line, the curve's glyph (its shape and size, open when its inside is open) in the legend's own
// TEXT colour (`currentColor` of the row, so a chosen legend text colour and the light and dark themes follow). One rule with the export
// (`calc/figure_color_swatch.py`): a coloured curve has no single colour, so its row names the glyph and the colour key explains the colours (a
// colour taken from the scale, pale yellow at the top of viridis, can vanish on the paper). A curve with no size and no shape chosen gets a plain
// disc. Lazy: the marks chunk; `LegendSample` asks `marks()?.colorSwatch(...)`.

import { createElement as h } from "react";
import type { ReactElement } from "react";

import { FILLED_SHAPES, markerSubpaths } from "./markers";
import type { SeriesStyle } from "./seriesStyleTypes";

export function colorSwatch(s: SeriesStyle, lenEm?: number): ReactElement {
  const wide = lenEm ? Math.round(lenEm * 15) : 24;
  const shape = (s.marker && s.markerShape) || "circle"; // the size and shape count only with markers on, as for the points
  const radius = Math.max(2, Math.min(4.5, ((s.marker && s.markerSize) || 5) / 2));
  const colour = "currentColor";
  const common = { stroke: colour, strokeWidth: 1.5, fill: s.markerFill === "hollow" || !(shape === "circle" || FILLED_SHAPES.has(shape)) ? "none" : colour };
  const [cx, cy] = [wide / 2, 6];
  const body = shape === "circle"
    ? [h("circle", { key: 0, cx, cy, r: radius, ...common })]
    : markerSubpaths(shape, cx, cy, radius).map((sub, k) => h(FILLED_SHAPES.has(shape) ? "polygon" : "polyline", { key: k, points: sub.map(([x, y]) => `${x},${y}`).join(" "), ...common }));
  return h("svg", { className: "ln qzk-legend-sample", viewBox: `0 0 ${wide} 12`, "aria-hidden": true, "data-line": "false", "data-marker": shape }, ...body);
}
