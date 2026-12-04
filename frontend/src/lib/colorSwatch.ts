// The legend swatch of a coloured curve that was given a size or a shape (wave 53): no line, the curve's glyph (its shape and size, open when its
// inside is open) in the TOP colour of the curve's colour scale. One rule with the export (`calc/figure_color_swatch.py`): a coloured curve has no
// single colour, its row names the symbol, and the colour at the top of the key is the one end a reader ties to the colour bar. A curve nobody sized
// or shaped keeps the swatch it always had (the caller gets null). Lazy: the marks chunk; `LegendSample` asks `marks()?.colorSwatch(...)`.

import { createElement as h } from "react";
import type { ReactElement } from "react";

import { colormap } from "./colormap";
import { cleanColorScale, rampStops } from "./colorScale";
import { FILLED_SHAPES, markerSubpaths } from "./markers";
import type { SeriesStyle } from "./seriesStyleTypes";

/** Did the user choose a size or a shape for the points? (the export's `chosen`). */
export const chosenLook = (s: SeriesStyle): boolean => !!s.marker && (s.markerSize != null || !!s.markerShape);

/** The colour at the top of the style's colour scale as `rgb(...)`. */
export function topColour(s: SeriesStyle): string {
  const base = s.colormap ?? "viridis";
  const look = cleanColorScale(s.colorScale);
  const [r, g, b] = look ? (rampStops(look, base).at(-1) ?? [0, 0, 0]) : colormap(base, 1);
  return `rgb(${r}, ${g}, ${b})`;
}

export function colorSwatch(s: SeriesStyle, lenEm?: number): ReactElement | null {
  if (!chosenLook(s)) return null;
  const wide = lenEm ? Math.round(lenEm * 15) : 24;
  const shape = s.markerShape ?? "circle";
  const radius = Math.max(2, Math.min(4.5, (s.markerSize ?? 5) / 2));
  const colour = topColour(s);
  const common = { stroke: colour, strokeWidth: 1.5, fill: s.markerFill === "hollow" || !(shape === "circle" || FILLED_SHAPES.has(shape)) ? "none" : colour };
  const [cx, cy] = [wide / 2, 6];
  const body = shape === "circle"
    ? [h("circle", { key: 0, cx, cy, r: radius, ...common })]
    : markerSubpaths(shape, cx, cy, radius).map((sub, k) => h(FILLED_SHAPES.has(shape) ? "polygon" : "polyline", { key: k, points: sub.map(([x, y]) => `${x},${y}`).join(" "), ...common }));
  return h("svg", { className: "ln qzk-legend-sample", viewBox: `0 0 ${wide} 12`, "aria-hidden": true, "data-line": "false", "data-marker": shape }, ...body);
}
