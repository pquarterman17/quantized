// Symbol details (origin gap audit 4 G10), the canvas half: a series' marker
// EDGE colour, FILL colour, fill opacity and "symbol every N points". Part of
// the lazy marks chunk (`marksImpl` re-exports it; `marksLoader.usesMarks`
// asks for it), so a plot that uses none of them pays nothing. The export is
// `calc/figure_symbols.py`, which follows the same rules:
//
// * an edge or fill colour, or an opacity, fills every closed glyph (the circle
//   included, as matplotlib's default face is filled) with the fill colour,
//   default the series colour; the opacity applies to the fill only;
// * an open symbol (`markerFill: "hollow"`) keeps no fill, and an open glyph
//   (plus, cross, star) has none to fill;
// * the skip keeps every Nth DRAWN point (finite x and y) of the series,
//   counted in row order over all its rows, so a zoom never moves which points
//   carry a symbol.

import type uPlot from "uplot";

import { bodyIsEdge, openBody } from "./contrastColor";
import { glyphCentre, MIN_MARKER_PX } from "./markers";
import { plotStyle } from "./plotStylePrefs";
import { isOpenKind, kindSubpath, validKind } from "./symbolGeometry";
import { originEdged, validEdgeWidth } from "./symbolLook";
import { isClosedShape, paintSpec } from "./symbolPainter";
import { validAlpha, validEvery, validText } from "./symbolSanitize";
import type { SeriesStyle } from "./types";
import { translucent } from "./uplotFill";
import { plotRatio } from "./plotRatio";

/** The rows of every `n`th drawn point of a series (a uPlot points filter). */
export function everyNth(n: number): uPlot.Series.Points.Filter {
  return (u, sidx) => {
    const xs = u.data[0] as readonly (number | null | undefined)[];
    const ys = u.data[sidx] as readonly (number | null | undefined)[];
    const out: number[] = [];
    for (let i = 0, k = 0; i < ys.length; i++) {
      const x = xs[i];
      const y = ys[i];
      if (x == null || y == null || !Number.isFinite(x) || !Number.isFinite(y)) continue;
      if (k++ % n === 0) out.push(i);
    }
    return out;
  };
}

/** One of Origin's other shapes (`markerKind`): a paths builder of its own, filled like a closed glyph. */
function kindPoints(points: uPlot.Series.Points, style: SeriesStyle, stroke: string): uPlot.Series.Points {
  const kind = style.markerKind;
  if (!validKind(kind)) return { ...points };
  const half = Math.max(style.markerSize ?? plotStyle.markerSize, MIN_MARKER_PX) / 2; // the drawn size (a circle fallback is one px wider, `markers.seriesPoints`)
  const open = isOpenKind(kind);
  const paths: uPlot.Series.Points.PathBuilder = (u, sidx, i0, i1, filt) => {
    const r = half * plotRatio(u); // positions are device px, and so is uPlot's own circle
    const path = new Path2D();
    const xd = u.data[0] as (number | null)[];
    const yd = u.data[sidx] as (number | null)[];
    const yScale = u.series[sidx].scale ?? "y";
    for (let k = filt ? 0 : i0; k <= (filt ? filt.length - 1 : i1); k++) {
      const i = filt ? filt[k] : k;
      const xv = xd[i];
      const yv = yd[i];
      if (xv == null || yv == null) continue;
      const pts = kindSubpath(kind, ...glyphCentre(u, xv, yv, yScale), r);
      pts.forEach(([px, py], j) => (j === 0 ? path.moveTo(px, py) : path.lineTo(px, py)));
      if (!open) path.closePath();
    }
    return { stroke: path, fill: open ? null : path };
  };
  return { ...points, paths, stroke, ...(open ? {} : { fill: style.markerFill === "hollow" ? "transparent" : stroke }) };
}

/** `points` (what `markers.seriesPoints` built for this series, drawn in
 *  `stroke`) with the style's symbol details laid over it. `color` resolves a
 *  stored edge / fill colour (a token or hex) for this canvas, contrast-checked
 *  like the stroke. Unchanged when the style sets none. */
export function symbolPoints(
  points: uPlot.Series.Points,
  style: SeriesStyle | undefined,
  stroke: string,
  color: (c: string) => string,
): uPlot.Series.Points {
  if (!style || !points.show) return points;
  if ((validText(style.markerText) || (style as { markerTexts?: unknown }).markerTexts) && !style.bars) return { ...points, show: false }; // the text replaces the glyph (item 24)
  const alpha = validAlpha(style.markerAlpha) ? style.markerAlpha : undefined; // as the export (review L5)
  // A body that differs from its edge is drawn in its stored colour: the EDGE is what stands out from the page, so a white body
  // (Origin's open symbol, F-1800) stays white on a light canvas, where the contrast rule of a line would turn it into the ink.
  const own = style.markerEdge ?? style.color ?? stroke;
  const body = (c: string) => (/^#[0-9a-f]{6}$/i.test(c) && !bodyIsEdge(own, c) ? openBody(own, style.markerEdge ? color(style.markerEdge) : stroke, c) : color(c));
  // An inside (a dot, a plus, an X, a line, half in the other colour) or a jitter: the painter stamps the symbols (`symbolPainter.ts`).
  const shown = style.marker === true;
  const kind = shown && validKind(style.markerKind) ? style.markerKind : undefined;
  const shape = kind ?? (shown ? (style.markerShape ?? "circle") : "circle");
  const size = shown ? Math.max(style.markerSize ?? plotStyle.markerSize, MIN_MARKER_PX) : plotStyle.markerSize;
  const edgeW = validEdgeWidth(style.markerEdgeWidth) ? style.markerEdgeWidth : 1;
  // An edge that is Origin's own lies INSIDE the size (F-1800): the painter draws the glyph that much smaller, so its outer width is the size.
  const inside = shown && originEdged(style) && isClosedShape(shape);
  const paint = paintSpec(style, shape, inside ? Math.max(size - edgeW, 0) : size, edgeW, {
    edge: style.markerEdge ? color(style.markerEdge) : stroke,
    fill: style.markerFill === "hollow" ? null : style.markerFillColor ? body(style.markerFillColor) : stroke,
  }, inside);
  if (paint) return { show: false, qzPaint: paint } as uPlot.Series.Points; // native points off, as for a text symbol
  const out = kindPoints(points, style, stroke);
  if (style.markerEdge || style.markerFillColor || alpha != null) {
    out.stroke = style.markerEdge ? color(style.markerEdge) : stroke;
    // A closed glyph already has a fill; the circle (no `paths`) gets one.
    if (style.markerFill !== "hollow" && (!points.paths || points.fill)) {
      const face = style.markerFillColor ? body(style.markerFillColor) : stroke;
      out.fill = alpha != null && alpha < 1 ? translucent(face, Math.round(alpha * 100)) : face;
    }
  }
  if (validEvery(style.markerEvery)) out.filter = everyNth(style.markerEvery);
  if (validEdgeWidth(style.markerEdgeWidth)) {
    // The edge is `markerEdgeWidth` wide (0 = none); a glyph is `size` across PLUS its edge, as matplotlib draws it, so the
    // circle (uPlot's own, `size` across in all) asks for that much more, and a path glyph already grows with its stroke.
    out.width = style.markerEdgeWidth;
    if (!out.paths) out.size = Math.max(style.markerSize ?? plotStyle.markerSize, MIN_MARKER_PX) + style.markerEdgeWidth;
  }
  return out;
}
