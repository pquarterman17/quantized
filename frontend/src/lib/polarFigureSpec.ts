// The polar view's publication request: what "Export figure…", "Copy figure"
// and "Send figure to report" send while the Stage shows the polar canvas.
//
// They used to send the ordinary XY request, and the renderer drew a Cartesian
// figure — silent wrong output. This builds the request from the SAME inputs
// `Stage/PolarStageCore` draws from, through the same helpers (`lib/polar.ts`):
//   - angle = the `time` column (no `x_key`), radius = `polarChannels(yKeys)`;
//   - the dataset's analysis view, matching the canvas: manual
//     exclusions and Data Filter failures are omitted on both paths, and the
//     plot's row window (`PlotView.rowRange`) narrows it first, as on the canvas;
//   - `POLAR_CANVAS` (degrees, counter-clockwise, 0 east) and the geometry the canvas draws, ONE object
//     (`lib/polarOptions.resolvePolar`): the radial range (centre first, values clamped), its rings, and, when the
//     user set them, the direction, where zero stands, the spoke step, a log radius and where the radius labels
//     stand (`polarWire`), all sent explicitly (`routes/export_figures_polar`);
//   - per-series COLOUR, at the canvas' palette positions, the canvas' width (`polarLineWidth`: the Series card's
//     width, else `POLAR_LINE_PX`), its dash and its symbols (shape, size) — the style preset's `line_width`
//     never applies (`exportLineWidth`'s rule);
//   - the grid toggle; legend renames; the legend itself, as the screen draws it (`lib/polarLegendWire.ts`).
// Imported only by lazily-loaded export modules (via figureSpecStage).

import type { FigureSpec } from "./api/figures";
import { axisTitleLookWire } from "./exportAxisTitles";
import { buildExportStyles, toWireSeriesStyles } from "./exportStyles";
import type { FigureRenderOpts } from "./figureSpec";
import { pageSizeInches } from "./pageGeometry";
import type { PlotView } from "./plotview";
import { POLAR_CANVAS, polarChannels, polarLineWidth, polarRadialRange } from "./polar";
import { type PolarLegendView } from "./polarLegend";
import { polarLegendWire } from "./polarLegendWire";
import { polarWire, resolvePolar } from "./polarOptions";
import { filledPositions } from "./measuredCut";
import { rangedAnalysisView } from "./rangedView";
import type { Dataset } from "./types";

export type PolarSpecView = Pick<PlotView, "yKeys" | "seriesStyles" | "seriesLabels" | "showGrid" | "pageSetup" | "rowRange" | "polar" | "axisLabelStyles" | "titleFont" | "plotTitle"> & PolarLegendView;

export function buildPolarFigureSpec(
  st: PolarSpecView,
  ds: Dataset,
  stem: string,
  o: FigureRenderOpts,
): FigureSpec {
  // The plot's row window narrows the analysis rows first, as on the canvas; one that does not fit is refused, never clamped.
  const view = rangedAnalysisView(ds, st.rowRange);
  if (st.rowRange && ds.pending != null) throw new Error("Plot row range: the worksheet's full data is still loading.");
  if (view.refusal) throw new Error(`Plot row range: ${view.refusal}.`);
  const data = view.data ?? ds.data;
  // The rows filled between a SIMS element's own depths are not its points: named in its `skip_rows`, as on the XY figure.
  const filled = (channel: number) => filledPositions(ds.data, view.data ? view.rowIds : null, channel);
  const channels = polarChannels(st.yKeys, data.labels.length);
  // The geometry the canvas draws (`PolarStageCore`), sent field by field: one object, so screen and file are told the same.
  const geo = resolvePolar(st.polar, polarRadialRange(data.values, channels, new Map(channels.map((c) => [c, filled(c)] as const))));
  const styles = toWireSeriesStyles(buildExportStyles(channels, st.seriesStyles), false).map((s, i) => {
    const legend = st.seriesLabels[channels[i]];
    const own = st.seriesStyles[channels[i]];
    const skip = [...filled(channels[i])].sort((a, b) => a - b);
    return {
      ...(skip.length ? { skip_rows: skip } : {}),
      ...(s?.color ? { color: s.color } : {}), ...(legend ? { legend } : {}), width: polarLineWidth(own),
      // dash and symbols, as the canvas draws them (the symbol's size is sent: the canvas' own default is 5)
      ...(s?.line ? { line: s.line } : {}), ...(s?.dash ? { dash: s.dash } : {}),
      ...(own?.marker ? { marker: true, marker_size: own.markerSize ?? 5, ...(own.markerShape ? { marker_shape: own.markerShape } : {}) } : {}),
    };
  });
  const { legend, text_fonts } = polarLegendWire(st, channels); // where the screen's legend stands, its title, font and look
  return {
    dataset: data,
    y_keys: channels,
    polar: { ...POLAR_CANVAS, r_lim: [geo.rFrom, geo.rTo], r_ticks: geo.rTicks, grid: st.showGrid, ...polarWire(geo), legend },
    ...(text_fonts ? { text_fonts } : {}),
    ...axisTitleLookWire(st), // the caption's (X) and the radial title's (Y) look
    fmt: o.fmt,
    style: o.style,
    dpi: o.dpi,
    ...(st.pageSetup ? pageSizeInches(st.pageSetup) : {}),
    title: o.title,
    x_label: o.xLabel || undefined,
    y_label: o.yLabel || undefined,
    series_styles: styles,
    ...(o.greyscale ? { greyscale: true } : {}),
    filename: stem,
  };
}
