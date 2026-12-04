// A saved (Library) figure of a radar chart, exported: the document's view carries `polarMode` and `chart`, and the XY builder
// (`figureSpec.buildFigureSpecFromDocument`) would draw rows against X, a different picture. This builds the radar request from the
// document's own view and data instead, the one the live stage sends (`radarFigureSpec`), so a figure exported without being opened
// is the figure on screen. A frozen document reads only its snapshot, never the live sheet's exclusions.

import type { FigureSpec } from "./api/figures";
import type { FigureDocument } from "./figureDocument";
import type { FigureDocumentRenderOpts } from "./figureSpec";
import type { PlotView } from "./plotview";
import { buildRadarFigureSpec } from "./radarFigureSpec";
import type { DataStruct, Dataset } from "./types";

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
