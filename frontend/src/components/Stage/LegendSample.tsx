import { LEGEND_SWATCH_INSET } from "../../lib/legendSwatchInset";
import { useEffect } from "react";

import { loadMarks, marks, useMarksVersion } from "../../lib/marksLoader";
import { markerDecision, seriesTrace } from "../../lib/markers";
import type { DefaultTrace, MarkerShape, SeriesStyle } from "../../lib/types";

interface LegendSampleProps {
  color: string;
  style?: SeriesStyle;
  defaultTrace?: DefaultTrace;
  /** Fill the default circle with `color` (the canvas' selected-row companion). */
  filled?: boolean;
  /** The legend look's swatch length in ems of the row's text (`PlotView.legendLook.swatch`); absent = the 24 unit swatch. */
  lenEm?: number;
}

// The two kinds that always existed draw here; the others come with the marks chunk (a swatch is solid until it lands).
const DASH_SVG: Record<string, string | undefined> = { dashed: "6 3", dotted: "1.5 3" };

const css = (c?: string) => c && (c.startsWith("--") ? `var(${c})` : c);

function marker(shape: MarkerShape, color: string, radius: number, filled = false, style?: SeriesStyle, cx = 12) {
  const interior = style?.markerFill;
  // Gap audit 4 G10: edge / fill colour and fill opacity, as `lib/symbolDetails.ts` draws them.
  const detailed = style?.markerEdge || style?.markerFillColor || style?.markerAlpha != null;
  // Gap audit 2 #6: the canvas' open / solid interior (`markers.seriesPoints`).
  const face = interior === "hollow" ? "none" : css(style?.markerFillColor) ?? color;
  const cy = 6;
  const edgeless = style?.markerEdgeWidth === 0 && !["plus", "cross", "star"].includes(shape); // no edge on the canvas, none here (F-1612)
  const common = { stroke: css(style?.markerEdge) ?? color, strokeWidth: edgeless ? 0 : 1.5, fillOpacity: style?.markerAlpha };
  // One of Origin's other shapes (`lib/symbolGeometry.ts`, the outline the canvas and the export draw): once the marks chunk is in.
  const look = (style?.markerKind || style?.markerInterior) && marks()?.lookSwatch(style, shape, cx, cy, radius, face, common);
  if (look) return look;
  switch (shape) {
    case "square":
      return <rect x={cx - radius} y={cy - radius} width={radius * 2} height={radius * 2} fill={face} {...common} />;
    case "triangle":
      return <polygon points={`${cx},${cy - radius} ${cx + radius},${cy + radius} ${cx - radius},${cy + radius}`} fill={face} {...common} />;
    case "downtriangle":
      return <polygon points={`${cx},${cy + radius} ${cx - radius},${cy - radius} ${cx + radius},${cy - radius}`} fill={face} {...common} />;
    case "diamond": { // the square turned 45 degrees (`markers.markerSubpaths`), kept inside the swatch's height
      const q = Math.min(radius * Math.SQRT2, 5.6);
      return <polygon points={`${cx},${cy - q} ${cx + q},${cy} ${cx},${cy + q} ${cx - q},${cy}`} fill={face} {...common} />;
    }
    case "plus":
      return <path d={`M${cx - radius} ${cy}H${cx + radius}M${cx} ${cy - radius}V${cy + radius}`} fill="none" {...common} />;
    case "cross":
      return <path d={`M${cx - radius} ${cy - radius}L${cx + radius} ${cy + radius}M${cx - radius} ${cy + radius}L${cx + radius} ${cy - radius}`} fill="none" {...common} />;
    case "star": {
      const d = radius * 0.7;
      return <path d={`M${cx - radius} ${cy}H${cx + radius}M${cx} ${cy - radius}V${cy + radius}M${cx - d} ${cy - d}L${cx + d} ${cy + d}M${cx - d} ${cy + d}L${cx + d} ${cy - d}`} fill="none" {...common} />;
    }
    default:
      // Match the canvas circle: series-colour stroke, filled like the export draws it.
      return <circle cx={cx} cy={cy} r={radius} fill={filled ? color : interior === "solid" || detailed ? face : interior === "hollow" ? "none" : face} {...common} />;
  }
}

/** Compact legend sample using the same trace/style precedence as buildOpts.
 *
 *  The marker half is not restated here — it comes from `markers.markerDecision`,
 *  the SAME function `markers.seriesPoints` builds the canvas' `points` config
 *  from. Restating it is how this swatch drifted: it took the glyph from
 *  `style.markerShape` whenever markers showed at all, so with P3.3's cycle on
 *  and a `Scatter` / `Line + markers` default trace the legend drew
 *  circle/square/triangle while the canvas drew three plain 5px circles and the
 *  export emitted no marker at all.
 *
 *  THIS SWATCH CHANGED WITH THE PREFERENCE OFF TOO, deliberately — the one
 *  render path the third review found where "off is byte-identical to before the
 *  feature" does not hold, which is why that claim is now narrowed rather than
 *  repeated (plans/PRIMARY_SOFTWARE_AUDIT_PLAN.md P3.3, "Off is the identity,
 *  with ONE stated exception"). A
 *  stored `{marker:false, markerShape, markerSize}` on a `Scatter` /
 *  `Line + markers` series used to render that stored glyph at that stored size
 *  (the old local rule was `marker || scatter || line+markers` for WHETHER, then
 *  `style.markerShape ?? "circle"` for WHICH — so `marker:false` still drew a
 *  diamond). `SeriesStyleCard` keeps both fields when "Markers" is unticked, so
 *  the combination is ordinary. The canvas has never drawn that glyph: with
 *  `marker` off, `buildOpts` gives uPlot's plain 5px circle. The legend was
 *  simply wrong, and the swatch now says circle. Frozen as a literal
 *  expectation in `PlotLegend.test.tsx` ("the deliberate OFF-state change"), not
 *  filed under byte-identical — the 32-combination differential OFF proof beside
 *  it compares this component against ITSELF and structurally cannot see it. */
export default function LegendSample({ color, style, defaultTrace = "Line", filled, lenEm }: LegendSampleProps) {
  useMarksVersion(); // a swatch of a newer dash kind redraws when the marks chunk lands
  // A plain bar curve asks for the chunk too: its swatch is a box (the export's), which only the chunk draws. The canvas does not wait for it.
  useEffect(() => { if ((style?.bars || (style?.fill && style.fill !== "none")) && !marks()) void loadMarks(); }, [style?.bars, style?.fill]); // an area / a fit band's box too
  const bar = marks()?.barSwatch(style, color, lenEm); // wave 50: a bar / an area with a look: box, border, pattern
  if (bar) return bar;
  const coloured = style?.colorBy != null && marks()?.colorSwatch(style, lenEm); // wave 53: a coloured curve with a chosen size or shape
  if (coloured) return coloured;
  const width = style?.width ?? (seriesTrace(style, defaultTrace) === "Scatter" ? 0 : 1.5);
  const showLine = width > 0;
  const { show: showMarker, shape, size } = markerDecision(style, defaultTrace);
  const radius = Math.max(2, Math.min(4.5, size / 2));
  // Plan item 24: a text symbol's swatch is the text (the first character of per-point text), not a marker.
  const wide = lenEm ? Math.round(lenEm * 15) : 24; // 15 units per em, so a swatch of 1.6 ems is today's 24 (the box's CSS height follows its width)
  // A series whose only mark is its drop lines (no line, no marker) would list as a blank row: its swatch is a short stick, as the export's (`calc/figure_stick_swatch.py`).
  const stick = !showLine && !showMarker && !style?.bars && !style?.markerText?.trim() ? style?.dropLines : undefined;
  const glyph = !style?.bars && style?.markerText?.trim()[0]; // (per-point text: its first character, set by `withMarkerTexts`)

  return (
    <svg
      className="ln qzk-legend-sample"
      viewBox={`0 0 ${wide} 12`}
      aria-hidden="true"
      data-line={showLine ? "true" : "false"}
      data-marker={showMarker ? shape : "none"}
    >
      {showLine && (
        <line
          x1={LEGEND_SWATCH_INSET}
          x2={wide - LEGEND_SWATCH_INSET}
          y1="6"
          y2="6"
          stroke={color}
          strokeWidth={Math.max(1, Math.min(4, width))}
          strokeDasharray={style?.line ? ((style.dash !== "origin" && DASH_SVG[style.line]) || marks()?.dashSvg(style.line, style.dash, 0.75, width)) : undefined}
          strokeOpacity={style?.lineAlpha != null && !style.bars ? style.lineAlpha : undefined}
        />
      )}
      {stick && (
        <g data-stick={stick} stroke={css(style?.dropColor) ?? color} strokeWidth={Math.max(1, Math.min(4, style?.dropWidth ?? 1))}>
          {stick !== "y" && <line x1={wide / 2} x2={wide / 2} y1="1" y2="11" />}
          {stick !== "x" && <line x1={LEGEND_SWATCH_INSET} x2={wide - LEGEND_SWATCH_INSET} y1="6" y2="6" />}
        </g>
      )}
      {glyph ? <text className="qzk-lg" x={wide / 2} y="6" fill={style?.markerTextColor ?? color} style={{ fontFamily: style?.markerTextFont }}>{glyph}</text> : showMarker && marker(shape, color, radius, filled, style, wide / 2)}
    </svg>
  );
}
