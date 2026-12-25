// Marker glyphs for series points. uPlot draws filled circles by default; other
// shapes need a custom `points.paths` builder. The geometry (markerSubpaths) is a
// pure function of centre + radius so it's unit-testable without a canvas; the
// thin markerPaths wrapper turns it into Path2D at draw time. (#14)

import type uPlot from "uplot";

import type { DefaultTrace, MarkerShape, SeriesStyle } from "./types";
import { plotStyle } from "./plotStylePrefs";
import { plotRatio } from "./plotRatio";

// `MARKER_SHAPES` (the shape pickers' labelled list) lives in
// lib/markerShapes.ts: only lazy menus and cards read it (bundle diet slice
// 24). Not re-exported.

/** Closed (filled) shapes vs. open (stroke-only) glyphs. */
export const FILLED_SHAPES: ReadonlySet<MarkerShape> = new Set<MarkerShape>([
  "square",
  "triangle",
  "downtriangle",
  "diamond",
]);

/** The subpaths (each a polyline of [x,y]) for a glyph centred at (cx,cy) with
 *  radius r. Filled shapes are single closed polygons; open glyphs are line
 *  segments. `circle` returns [] (uPlot's built-in renderer handles it). */
export function markerSubpaths(
  shape: MarkerShape,
  cx: number,
  cy: number,
  r: number,
): [number, number][][] {
  const d = r * 0.7; // diagonal reach for the asterisk
  switch (shape) {
    case "square":
      return [[[cx - r, cy - r], [cx + r, cy - r], [cx + r, cy + r], [cx - r, cy + r]]];
    case "triangle":
      return [[[cx, cy - r], [cx + r, cy + r], [cx - r, cy + r]]];
    case "downtriangle":
      return [[[cx, cy + r], [cx - r, cy - r], [cx + r, cy - r]]];
    case "diamond": { // a square of the same size turned 45 degrees, as Origin draws it (a corner is 1.41 r out) and matplotlib's "D"
      const q = r * Math.SQRT2;
      return [[[cx, cy - q], [cx + q, cy], [cx, cy + q], [cx - q, cy]]];
    }
    case "plus":
      return [
        [[cx - r, cy], [cx + r, cy]],
        [[cx, cy - r], [cx, cy + r]],
      ];
    case "cross":
      return [
        [[cx - r, cy - r], [cx + r, cy + r]],
        [[cx - r, cy + r], [cx + r, cy - r]],
      ];
    case "star":
      return [
        [[cx - r, cy], [cx + r, cy]],
        [[cx, cy - r], [cx, cy + r]],
        [[cx - d, cy - d], [cx + d, cy + d]],
        [[cx - d, cy + d], [cx + d, cy - d]],
      ];
    default:
      return []; // circle
  }
}

/** Where a point's glyph is centred on the canvas, in device px. On a turned plot (horizontal bars, X and Y exchanged:
 *  lib/uplotOrient.ts) uPlot's position of x runs DOWN the canvas and the position of y across it, so the two swap; the
 *  glyph itself stays upright, as the export draws it. Every glyph builder uPlot calls reads its centre here: one that
 *  took (position of x, position of y) drew a turned plot's symbols mirrored about the diagonal, most of them outside
 *  a plot that is not square. */
export function glyphCentre(u: uPlot, xv: number, yv: number, yScale: string): [number, number] {
  const a = u.valToPos(xv, "x", true);
  const b = u.valToPos(yv, yScale, true);
  return u.scales?.x?.ori === 1 ? [b, a] : [a, b];
}

/** A uPlot `points.paths` builder for a glyph, or undefined for the default
 *  circle (let uPlot draw it). Builds one Path2D over all visible points. */
export function markerPaths(
  shape: MarkerShape,
  size: number,
): uPlot.Series.Points.PathBuilder | undefined {
  if (shape === "circle") return undefined;
  const closed = FILLED_SHAPES.has(shape);
  return (u, sidx, i0, i1, filt) => {
    const r = (size / 2) * plotRatio(u); // positions are device px, and so is uPlot's own circle
    const path = new Path2D();
    const xd = u.data[0] as (number | null)[];
    const yd = u.data[sidx] as (number | null)[];
    const yScale = u.series[sidx].scale ?? "y";
    for (let k = filt ? 0 : i0; k <= (filt ? filt.length - 1 : i1); k++) { // `filt`: a symbol skip (G10)
      const i = filt ? filt[k] : k;
      const xv = xd[i];
      const yv = yd[i];
      if (xv == null || yv == null) continue;
      const [cx, cy] = glyphCentre(u, xv, yv, yScale);
      for (const sub of markerSubpaths(shape, cx, cy, r)) {
        sub.forEach(([px, py], k) => (k === 0 ? path.moveTo(px, py) : path.lineTo(px, py)));
        if (closed) path.closePath();
      }
    }
    return { stroke: path, fill: closed ? path : null };
  };
}

/** The canvas' marker size (CSS px) when a series names none. Every export
 *  sends it verbatim as `marker_size` (read as points) for such a marker, a
 *  default-trace one (`exportDefaultTrace`) or a sizeless explicit one
 *  (`exportStyles.toWireSeriesStyles`), never the style preset's size. */
export const DEFAULT_MARKER_PX = 5; // the pref default; the size in effect is `plotStyle.markerSize` (Preferences ▸ Plot)

/** The smallest marker drawn (CSS px / points). uPlot's circle radius is
 *  `(size - points.width) / 2` with `points.width` defaulting to 1, so an Origin
 *  symbol size of 0.5 (or 0) gave a NEGATIVE radius, `arc()` threw, and the
 *  dots never drew. 2 leaves a 0.5 px radius under that 1 px edge. Mirrored by
 *  `calc/figure.py` `_MIN_MARKER_PT` so screen and export agree. */
export const MIN_MARKER_PX = 2;

/**
 * Whether a series draws markers, and WHICH GLYPH — the one rule the canvas
 * (`seriesPoints` below) and the legend swatch (`Stage/LegendSample.tsx`) both
 * call, shared rather than restated, because the legend restating it is exactly
 * how it drifted: with P3.3's cycle on and a `Scatter` / `Line + markers`
 * default trace, the legend drew circle/square/triangle from
 * `style.markerShape` while the canvas drew three plain circles and the export
 * emitted no marker at all.
 *
 * The publication export is NOT a third caller, and stating it as one would
 * overstate the agreement. `exportStyles.buildExportStyles` shares only the
 * EXPLICIT half of this rule (`if (st?.marker)`); it has no `defaultTrace` to
 * consult. Every export builder lays the trace over its request afterwards
 * (`exportDefaultTrace.withDefaultTrace`) as a plain circle of
 * `DEFAULT_MARKER_PX`. That is WHY the default-trace branch below must not
 * cycle a glyph: the wire carries no glyph for it to follow.
 *
 * The two branches are SEPARATE on purpose. An explicit `marker` honours
 * `markerShape`/`markerSize` — and, via `seriesStyleCycle.resolveSeriesStyle`,
 * the P3.3 auto glyph cycle, which arrives here already applied. The ambient
 * default trace draws uPlot's own 5px circle and reads NEITHER field, because
 * `buildExportStyles` emits a marker only for an EXPLICIT `style.marker`: a
 * shape or size taken from a default-trace series would be drawn on screen and
 * silently dropped from the PDF. Merging the two branches did exactly that, and
 * also made a stored `{marker:false, markerShape:"star", markerSize:11}` — a
 * combination `Inspector/SeriesStyleCard.tsx` keeps when "Markers" is unticked
 * — render an 11px star on a Scatter plot with the P3.3 preference OFF.
 */
export function markerDecision(
  style: SeriesStyle | undefined,
  trace: DefaultTrace,
  defaultSize: number = plotStyle.markerSize,
): { show: boolean; shape: MarkerShape; size: number } {
  if (style?.marker) {
    return { show: true, shape: style.markerShape ?? "circle", size: Math.max(style.markerSize ?? defaultSize, MIN_MARKER_PX) };
  }
  const t = seriesTrace(style, trace);
  return { show: t === "Scatter" || t === "Line + markers", shape: "circle", size: defaultSize };
}

/** The trace that fills a series' UNSET style fields: the Preferences default
 *  trace, or none ("Line") for an `explicit` style (`SeriesStyle.explicit`). */
export function seriesTrace(style: Pick<SeriesStyle, "explicit"> | null | undefined, trace: DefaultTrace): DefaultTrace {
  return style?.explicit === true ? "Line" : trace;
}

/**
 * The uPlot `points` config for one series, from `markerDecision` above — which
 * `uplotOpts.ts` used to spell out inline (the move funds that file's
 * shrink-only module pin).
 *
 * `stroke` is the series' resolved colour: open glyphs (+ x *) stroke only,
 * closed ones fill with it. A circle returns no paths builder — uPlot's own
 * built-in draws it, which is also what makes the default-trace branch above
 * come back out of here as the plain `{show:true, size:5}` it always was.
 */
export function seriesPoints(
  style: SeriesStyle | undefined,
  trace: DefaultTrace,
  stroke: string,
  defaultSize?: number,
): uPlot.Series.Points {
  const { show, shape, size } = markerDecision(style, trace, defaultSize);
  if (!show) return { show: false };
  const paths = markerPaths(shape, size);
  // Gap audit 2 #6: an open symbol paints no interior ("transparent": uPlot
  // fills an unset point fill white); a solid one fills the circle too.
  // (Gap audit 4 G10's edge / fill / opacity / skip: `lib/symbolDetails.ts`.)
  const interior = style?.markerFill === "hollow" ? { fill: "transparent" }
    : style?.markerFill === "solid" ? { fill: stroke } : null;
  return paths
    ? { show: true, size, paths, stroke, ...(FILLED_SHAPES.has(shape) ? (interior ?? { fill: stroke }) : {}) }
    // A plain circle is FILLED and as wide as the export draws it (item 55): uPlot's circle is `size` wide over its 1 px edge,
    // matplotlib's `size` wide PLUS its 1 pt edge, so the canvas asks for one more.
    : { show: true, size: size + 1, qzSize: size, ...(interior ?? { fill: stroke }) } as uPlot.Series.Points; // `qzSize`: the symbol's own size, which a gap to the line is measured from
}
