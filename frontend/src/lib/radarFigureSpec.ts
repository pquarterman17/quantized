// The radar view's publication request: what "Export figure…", "Copy figure" and "Send figure to report" send while the Stage shows
// the radar chart, and what a saved figure of one sends. Built from the SAME model the canvas draws (`lib/radarModel`): the rows are
// the analysis view under the plot's row window, the spokes' names and the legend texts are made HERE (so no renderer re-derives
// them), and the geometry goes field by field (`radarWire`). The curves' look is the canvas': colour at the canvas' palette
// positions, `polarLineWidth`, dash, symbols; the style preset's line width never applies. Imported only by lazy export modules.

import type { FigureSpec } from "./api/figures";
import { buildExportStyles, toWireSeriesStyles } from "./exportStyles";
import type { FigureDocument } from "./figureDocument";
import type { FigureDocumentRenderOpts, FigureRenderOpts } from "./figureSpec";
import { pageSizeInches } from "./pageGeometry";
import type { PlotView } from "./plotview";
import { POLAR_CANVAS, polarLineWidth } from "./polar";
import { radarModel } from "./radarModel";
import { radarWire } from "./radarOptions";
import type { DataStruct, Dataset } from "./types";

export type RadarSpecView = Pick<PlotView, "yKeys" | "seriesStyles" | "seriesLabels" | "showGrid" | "pageSetup" | "rowRange" | "chart">;

export function buildRadarFigureSpec(st: RadarSpecView, ds: Dataset, stem: string, o: FigureRenderOpts): FigureSpec {
  if (st.rowRange && ds.pending != null) throw new Error("Plot row range: the worksheet's full data is still loading.");
  const m = radarModel(ds, st.yKeys, st.seriesLabels, st.chart, st.rowRange);
  if (m.refusal || !m.data) throw new Error(m.refusal ?? "Nothing to draw.");
  const styles = toWireSeriesStyles(buildExportStyles(m.channels, st.seriesStyles), false).map((s, i) => {
    const own = st.seriesStyles[m.channels[i]];
    return {
      ...(s?.color ? { color: s.color } : {}), width: polarLineWidth(own),
      ...(s?.line ? { line: s.line } : {}), ...(s?.dash ? { dash: s.dash } : {}),
      ...(own?.marker ? { marker: true, marker_size: own.markerSize ?? 5, ...(own.markerShape ? { marker_shape: own.markerShape } : {}) } : {}),
    };
  });
  return {
    dataset: m.data,
    y_keys: m.channels,
    polar: {
      ...POLAR_CANVAS, grid: st.showGrid,
      radar: {
        ...radarWire(m.g), names: m.names, curve_names: m.curves.map((c) => c.name),
        fills: m.channels.map((ch) => st.seriesStyles[ch]?.fill === "under"), note: m.note,
      },
    },
    fmt: o.fmt,
    style: o.style,
    dpi: o.dpi,
    ...(st.pageSetup ? pageSizeInches(st.pageSetup) : {}),
    title: o.title,
    series_styles: styles,
    ...(o.greyscale ? { greyscale: true } : {}),
    filename: stem,
  } as FigureSpec;
}

// A saved (Library) figure of a radar chart, exported: its document's view carries `polarMode` and `chart`, and the XY builder would draw
// rows against X. A frozen document reads only its snapshot, never the live sheet's exclusions.
/** The radar request for `document`, or null when its view is not a radar chart. */
export function radarDocumentSpec(
  document: FigureDocument,
  dataset: Dataset | null | undefined,
  data: DataStruct,
  view: PlotView,
  stem: string,
  overrides: FigureDocumentRenderOpts,
): FigureSpec | null {
  if (!view.polarMode || view.chart?.kind !== "radar") return null;
  const frozen = document.data.mode === "frozen";
  const ds = (frozen || !dataset ? { id: document.id, name: document.name, data } : { ...dataset, data }) as Dataset;
  const spec = buildRadarFigureSpec(view, ds, stem, {
    fmt: overrides.fmt ?? document.output.format,
    style: overrides.style ?? document.output.stylePreset,
    dpi: overrides.dpi ?? document.output.dpi,
    title: overrides.title ?? view.plotTitle,
    greyscale: overrides.greyscale,
  });
  const filename = overrides.filename === undefined ? document.output.filename : overrides.filename;
  return { ...spec, transparent: overrides.transparent ?? document.output.transparent, filename: filename ?? stem };
}
