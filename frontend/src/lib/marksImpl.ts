// The lazy half of the data-driven marks (see `marksLoader.ts`): everything a
// plot that uses none of them must not pay for.

import type { ColorScatterSpec } from "./colorscatter";
import { cleanColorScale, resolveColorScale } from "./colorScale";
import { fmtNum } from "./format";
import { padBubbleScales } from "./bubbleScalePad"; // bubble axis padding
import { buildSizeKey, sizeDiameter, sizeLegendEntries } from "./sizescatter";
import type { DataStruct, SeriesStyle } from "./types";

export { SPLINE_PATHS, connectPathsOf } from "./uplotSpline";
export { symbolPoints } from "./symbolDetails"; // gap audit 4 G10
export { colorSwatch } from "./colorSwatch"; // wave 53: a coloured curve with a chosen size or shape, in the legend
export { lookSwatch } from "./lookSwatch"; // item 55: Origin's other shapes, in the legend
export { lineStylePaths, lineFrontPlugin } from "./uplotLineStyle"; // plan item 17
export { dashOf, dashSvg } from "./dashList"; // item 55: the kinds beyond dashed / dotted (the eager bundle keeps those two)
export { fadeLine } from "./uplotLineAlpha"; // item 55
export { textSymbolSpec } from "./uplotTextSymbols"; // plan item 24
export { applyLooks } from "./uplotBarLook"; // wave 50: the look of a bar / an area
export { barSwatch } from "./barSwatch"; // ... and its legend swatch
export { legendRowLeftOut, legendRowOrder, readLegendLook } from "./legendLookRead"; // the legend box's look and rows (PlotView.legendLook): drawn by every legend,
export { legendColumnSizes, legendLookCss } from "./legendLookCss";
export { legendRowRich } from "./legendRowRich"; // spans inside a legend row's text
export { inColumns } from "./legendColumns"; // ... sent by `legendLookWire` to every export. Eager code reaches them through `marks()`; the export wire is not here: it is imported by the export builders, which are lazy themselves
export { applyKinds, percentArgs } from "./uplotBarKinds";
export { barReach } from "./uplotBarReach"; // ... and what a bar brings into an automatic range // wave 52: fill baseline, 100 % stack, side-by-side bars
import { barValuePlugins } from "./uplotBarValues";
import { withMarkerTexts as markerTexts } from "./markerTextRows";
import { histBars } from "./histSeries";
export { histPaths, withHistograms } from "./histSeries"; // F-255 histogram series (Stage/usePlotPayload, uplotSeries)
/** Plan item 24 (Stage/usePlotPayload); a histogram series' style also says `bars` (histSeries.histBars). */
export const withMarkerTexts = (...a: Parameters<typeof markerTexts>): ReturnType<typeof markerTexts> => histBars(markerTexts(...a));
export const withVectors = vectorRows; // item 55 (Stage/usePlotPayload)
export { facetTextRefusal, facetTextStyles } from "./facetMarkerTexts"; // ... and the facet grid
export { withSpecTexts } from "./markerTextSpec"; // ... the finished export request (figureSpec)
export { padMarkerTextWire } from "./markerTextWire"; // ... a grey-excluded export pads them (excludedRowsExport)
export { rampedStyles } from "./seriesRampImpl"; // gap audit 4 G1 (Stage/useSeriesRamp)
import { colorScatterFill, paintColorPoint } from "./colorscatter";
import { dropLinePlugins, seriesStrokeColor } from "./uplotDropLines";
import { lineStyleSpec } from "./lineStyleSanitize";
import { rugPlugins } from "./uplotRug";
import type { PlotPayload } from "./plotdata";
import { vectorPlugins } from "./uplotVectors";
import { waterfallFillPlugin } from "./uplotWaterfallFill";
import { crossFillPlugins } from "./uplotCrossFill";
export { vectorReach } from "./uplotVectors"; // item 55: the arrows' ends in an automatic range
import { withVectors as vectorRows } from "./vectorRows";
import { lineFrontPlugin } from "./uplotLineStyle";
import { textSymbolPlugins, textSymbolSpec } from "./uplotTextSymbols";
import { painterPlugins } from "./symbolPainter";
import { tickHaloPlugins } from "./uplotTickHalo";
import { stackTotalPlugins } from "./uplotStackTotals";
import type uPlot from "uplot";
import { figureFont } from "./figureFont";
import { plotRatio } from "./plotRatio";

/** The canvas draw of size-by series (the eager `colorScatterPlugin` skips them): each point at its
 *  own diameter, in its colour-by colour or the series' stroke. */
export function sizeScatterPlugin(specs: Map<number, ColorScatterSpec>): uPlot.Plugin {
  return {
    hooks: {
      draw: (u: uPlot) => {
        const { ctx } = u;
        const { left, top, width, height } = u.bbox;
        const xs = u.data[0];
        const k = plotRatio(u); // a diameter is CSS px, as for uPlot's own points and the key
        ctx.save();
        ctx.beginPath();
        ctx.rect(left, top, width, height);
        ctx.clip();
        const shown: ColorScatterSpec[] = [];
        for (const [col, spec] of specs) {
          const ys = u.data[col];
          if (!ys || !spec.diam || spec.text || u.series[col]?.show === false) continue;
          shown.push(spec);
          const scaleKey = u.series[col]?.scale ?? "y";
          const flat = seriesStrokeColor(u, col);
          for (let i = 0; i < xs.length; i++) {
            const x = xs[i];
            const y = ys[i];
            const d = spec.diam[i];
            if (x == null || y == null || d == null) continue;
            const fill = colorScatterFill(spec, i) ?? (spec.flat ? flat : null); // G24: a row's own colour wins; a size-only series keeps its stroke
            if (fill === null) continue;
            paintColorPoint(ctx, u.valToPos(x, "x", true), u.valToPos(y, scaleKey, true), (d / 2) * k, fill, spec.shapes?.[i] ?? spec.shape, spec.hollow);
          }
        }
        drawSizeKey(u, shown); // a legend-hidden series takes its key with it
        ctx.restore();
      },
    },
  };
}

/** The size key, bottom right of the plot area (the export's second legend sits there too):
 *  the channel's label, then three discs at its min / middle / max with their values. */
function drawSizeKey(u: uPlot, specs: ColorScatterSpec[]): void {
  const { ctx } = u;
  const k = plotRatio(u);
  const { left, top, width, height } = u.bbox;
  const ink = getComputedStyle(document.documentElement).getPropertyValue("--text-faint").trim() || "#888";
  ctx.font = figureFont(11 * k);
  ctx.textAlign = "left";
  ctx.textBaseline = "middle";
  let y = top + height - 6 * k;
  const entries = sizeLegendEntries(specs);
  // The numbers stand whole at the plot's right edge and the discs clear of them (the biggest disc's edge, a gap, the widest number).
  const rMax = Math.max(0, ...entries.flatMap((e) => e.marks.map((m) => (m.px / 2) * k)));
  const wMax = Math.max(0, ...entries.flatMap((e) => e.marks.map((m) => ctx.measureText(fmtNum(m.value)).width)));
  const textX = left + width - 6 * k - wMax;
  const discX = Math.min(left + width - 40 * k, textX - 5 * k - rMax);
  for (const e of entries.reverse()) {
    for (const m of [...e.marks].reverse()) {
      const r = (m.px / 2) * k;
      y -= r;
      ctx.beginPath();
      ctx.arc(discX, y, r, 0, Math.PI * 2);
      ctx.fillStyle = ink;
      ctx.fill();
      ctx.fillText(fmtNum(m.value), textX, y);
      y -= r + 4 * k;
    }
    y -= 9 * k;
    ctx.fillText(e.label, discX - ctx.measureText(e.label).width / 2, y);
    y -= 14 * k;
  }
}

/** Everything `buildOpts` registers for the marks: drop lines and the size-by points. */
export function marksPlugins(
  styles: readonly (SeriesStyle | undefined)[] | undefined,
  columns?: Map<number, ColorScatterSpec>,
  xFixed?: boolean,
  fillPayload?: PlotPayload, // set when the view asks for the waterfall fill (lib/uplotWaterfallFill.ts)
  plotted?: readonly number[], // the channel of each display series: a fill between plots of two X blocks (F-1380)
): uPlot.Plugin[] {
  const sized = new Map([...(columns ?? [])].filter(([, s]) => s.diam));
  const padPlugin: uPlot.Plugin = { hooks: {}, opts: (_u, o) => { padBubbleScales(o.scales ?? {}, sized, xFixed); return o; } };
  const front = styles?.some((s) => lineStyleSpec(s)?.front) ? [lineFrontPlugin()] : []; // plan item 17
  const fill = fillPayload && waterfallFillPlugin(fillPayload, styles);
  return [...(fill ? [fill] : []), ...crossFillPlugins(styles, plotted), ...dropLinePlugins(styles), ...rugPlugins(styles), ...vectorPlugins(styles), ...front, ...textSymbolPlugins(styles), ...painterPlugins(styles), ...stackTotalPlugins(styles), ...barValuePlugins(styles), // item 24, wave 52 value on a bar
    ...(sized.size ? [sizeScatterPlugin(sized), padPlugin] : []), ...tickHaloPlugins(styles)]; // last: the numbers a big symbol covers are redrawn over it
}

/** Add N5 size-by to the colour-by columns: a size-only series gets a flat spec
 *  (its own stroke), a colour-by one keeps its colours; both gain the per-row
 *  diameters and the size key. A column with no finite size value is left as
 *  it was (the series then draws normally). Keyed like `buildColorByColumns`. */
export function withSizes(
  base: Map<number, ColorScatterSpec>,
  ds: DataStruct,
  plotted: readonly number[],
  styles: Record<number, SeriesStyle>,
): Map<number, ColorScatterSpec> {
  let out = base;
  plotted.forEach((ch, p) => {
    // Wave 53: the series' own colour scale (`lib/colorScale.ts`) over the column's range, one object for the points and the key.
    const style = styles[ch];
    const look = cleanColorScale(style?.colorScale);
    const spec = style?.colorBy == null ? undefined : out.get(p + 1);
    if (!spec || spec.flat) return;
    // The glyph and size the user chose for a coloured curve (the export draws them): a size only when one was set, so a curve nobody sized is drawn as ever.
    const size = style?.marker ? style.markerSize : undefined; // the export reads the size only with markers on
    const own = { ...(style?.marker && style.markerShape ? { shape: style.markerShape } : {}), ...(size && size > 0 ? { px: size } : {}) };
    if (!look && !Object.keys(own).length) return;
    if (out === base) out = new Map(base);
    const scale = look && resolveColorScale(look, spec.colormap, spec.lo, spec.hi);
    // With a scale the key reads the scale's own range and title.
    out.set(p + 1, { ...spec, ...own, ...(scale ? { scale, lo: scale.lo, hi: scale.hi, ...(scale.title ? { label: scale.title } : {}) } : {}) });
  });
  plotted.forEach((ch, p) => {
    const style = styles[ch];
    const sizeCh = style?.sizeBy;
    if (sizeCh == null) return;
    const key = buildSizeKey(ds, sizeCh, style?.sizeRange, style);
    if (!key) return;
    const have = out.get(p + 1);
    if (!have && style?.colorBy != null) return; // its colour column is empty: nothing drawn here
    const spec: ColorScatterSpec = have
      ? { ...have }
      : {
          channel: sizeCh, z: [], colormap: "viridis", lo: 0, hi: 1, flat: true,
          ...(style?.markerFill === "hollow" ? { hollow: true } : {}),
          ...(style?.markerShape ? { shape: style.markerShape } : {}),
        };
    spec.size = key;
    spec.diam = ds.values.map((row) => sizeDiameter(key, row[sizeCh]));
    if (out === base) out = new Map(base);
    out.set(p + 1, spec);
  });
  // Plan item 24: a text symbol replaces the glyph, so the colour layer does not paint its points beneath the text.
  plotted.forEach((ch, p) => {
    const spec = out.get(p + 1);
    const st = styles[ch];
    // `markerTextFrom` is the per-row source: its texts are derived later (withMarkerTexts), so the raw style names it.
    if (!spec || spec.text || !st || st.bars || (st.markerTextFrom == null && !textSymbolSpec(st))) return;
    if (out === base) out = new Map(base);
    out.set(p + 1, { ...spec, text: true });
  });
  return out;
}
