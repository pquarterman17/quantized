// The Smith view's publication request: what "Export figure…", "Copy figure", "Send figure to report" and a saved figure send while
// the Stage shows the Smith chart. Built from the SAME model the canvas draws (`lib/smithModel`): Gamma of every point (a missing
// cell is null, a point outside the unit circle is null and counted in the note), the grid's circles, arcs and labels, the caption
// that says what the two columns were read as, and the legend text, all made HERE and sent explicitly (`smithWire`). The trace's look
// is the canvas': colour at the first palette position, `polarLineWidth`, dash, symbols. Imported only by lazy export modules.

import type { FigureSpec } from "./api/figures";
import { buildExportStyles, toWireSeriesStyles } from "./exportStyles";
import type { FigureRenderOpts } from "./figureSpec";
import { pageSizeInches } from "./pageGeometry";
import type { PlotView } from "./plotview";
import { POLAR_CANVAS, polarLineWidth } from "./polar";
import { smithModel } from "./smithModel";
import { smithWire } from "./smithOptions";
import type { Dataset } from "./types";

export type SmithSpecView = Pick<PlotView, "yKeys" | "seriesStyles" | "seriesLabels" | "showGrid" | "showLegend" | "pageSetup" | "rowRange" | "chart">;

export function buildSmithFigureSpec(st: SmithSpecView, ds: Dataset, stem: string, o: FigureRenderOpts): FigureSpec {
  if (st.rowRange && ds.pending != null) throw new Error("Plot row range: the worksheet's full data is still loading.");
  const m = smithModel(ds, st.yKeys, st.seriesLabels, st.chart, st.rowRange);
  if (m.refusal || !m.points.length) throw new Error(m.refusal ?? "Nothing to draw.");
  const own = st.seriesStyles[m.cols[0]];
  const s = toWireSeriesStyles(buildExportStyles([m.cols[0]], st.seriesStyles), false)[0];
  const style = {
    ...(s?.color ? { color: s.color } : {}), width: polarLineWidth(own),
    ...(s?.line ? { line: s.line } : {}), ...(s?.dash ? { dash: s.dash } : {}),
    ...(own?.marker ? { marker: true, marker_size: own.markerSize ?? 5, ...(own.markerShape ? { marker_shape: own.markerShape } : {}) } : {}),
  };
  const labelled = m.points.flatMap((p) => (p.gamma && p.label ? [{ x: p.gamma[0], y: p.gamma[1], text: p.label }] : []));
  return {
    // The renderer reads no column (Gamma rides explicitly); the request still needs a sheet, so a one-row stand-in with the two names.
    dataset: { time: [0], values: [[0, 0]], labels: m.cols.map((c) => ds.data.labels[c] ?? `Series ${c + 1}`), units: ["", ""], metadata: {} },
    y_keys: [0, 1],
    polar: {
      ...POLAR_CANVAS, grid: st.showGrid,
      smith: { ...smithWire(m.grid), gamma: m.points.map((p) => p.gamma), name: st.showLegend ? m.name : "", caption: m.caption, note: m.note, point_labels: labelled },
    },
    fmt: o.fmt,
    style: o.style,
    dpi: o.dpi,
    ...(st.pageSetup ? pageSizeInches(st.pageSetup) : {}),
    title: o.title,
    series_styles: [style],
    ...(o.greyscale ? { greyscale: true } : {}),
    filename: stem,
  } as FigureSpec;
}
