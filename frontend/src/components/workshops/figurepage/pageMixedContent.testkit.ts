// The mixed-content specimen of docs/mixed_content_page.md: ONE asymmetric 2 x 3 page holding a graph (wide, across the
// top), a map snapshot (two thirds, below left) and a compact values table (one third, below right). Shared by the page
// tests and by the visual-check dump (pageMixedContent.test.ts), so the request that is looked at is the one tested.

import { createFigureDocument, type FigureDocument } from "../../../lib/figureDocument";
import { singleFitTable, DEFAULT_WANT } from "../../../lib/fitTableLayer";
import { createPageDocument } from "../../../lib/pageDocumentActions";
import { tableBlockOf, type PictureBlock, type TableBlock } from "../../../lib/pageBlock";
import { defaultPlotView } from "../../../lib/plotview";
import type { PageDocument } from "../../../lib/pageDocument";
import type { DataStruct } from "../../../lib/types";
import type { TableLayer } from "../../../lib/graphLayersSanitize";

export const SPECIMEN_DATA: DataStruct = {
  time: Array.from({ length: 41 }, (_, i) => 10 + i * 0.5),
  values: Array.from({ length: 41 }, (_, i) => [Math.round(2000 * Math.exp(-((10 + i * 0.5 - 20) ** 2) / 8) + 40)]),
  labels: ["Intensity"],
  units: ["counts"],
  metadata: {},
};
export const SPECIMEN_GRAPH: FigureDocument = createFigureDocument({
  id: "fig-graph", name: "Rocking curve", datasetId: "d1",
  view: { ...defaultPlotView(), yKeys: [0], plotTitle: "Rocking curve", xAxisLabel: "ω (deg)", yAxisLabel: "Intensity (counts)", yScale: "log" },
});

/** The cells of a real fit table (lib/fitTableLayer): what a graph's "Add results table" layer holds. */
export const SPECIMEN_FIT_ROWS = singleFitTable(["Amplitude", "Centre (deg)", "Width (deg)"], { params: [1960.2, 20.003, 1.412], errors: [18.4, 0.011, 0.021], R2: 0.9991, chiSqRed: 1.08 }, DEFAULT_WANT);
export const SPECIMEN_LAYER: TableLayer = { id: "lay1", kind: "table", at: [0.5, 0.1, 0.4, 0.4], rows: SPECIMEN_FIT_ROWS, header: true };

export const mapBlock = (png: string): PictureBlock => ({
  id: "blk-map", kind: "picture", name: "Reciprocal-space map", png,
  source: { kind: "map", id: "win-map", name: "Reciprocal-space map", revision: "1a2b3c4d", at: "2026-12-12T14:03:00.000Z" },
});
export const specimenTable = (): TableBlock => ({ ...tableBlockOf("win-1", "Rocking curve", SPECIMEN_LAYER, new Date("2026-12-12T14:05:00.000Z")), id: "blk-table" });

/** The page: slot 0 spans the whole top row (slots 1 and 2 stay empty under it), slot 3 spans two columns, slot 5 is one. */
export function specimenPage(png: string): PageDocument {
  const none = { figureId: null, label: null, title: null };
  return createPageDocument({
    id: "page-specimen", name: "Mixed-content specimen", rows: 2, cols: 3,
    panels: [
      { figureId: SPECIMEN_GRAPH.id, label: null, title: null, span: { rows: 1, cols: 3 } },
      { ...none }, { ...none },
      { ...none, span: { rows: 1, cols: 2 }, block: mapBlock(png) as unknown as Record<string, unknown> },
      { ...none },
      { ...none, block: specimenTable() as unknown as Record<string, unknown> },
    ],
    output: { format: "pdf", stylePreset: "aps_double", dpi: 300, labelFormat: "(a)", labelPos: "outside" },
  });
}
