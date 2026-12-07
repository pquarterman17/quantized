// A saved figure keeps a page's per-panel views in its view (docs/panels_own_contract.md, section 3: saved figures), and the
// Library's export of it, built WITHOUT opening the figure (`buildFigureSpecFromDocument`), reads none of them: the saved
// figure exports exactly as it did before the key existed, so no export can come out half-edited.
import { describe, expect, it } from "vitest";

import { createFigureDocument, figureDocumentToPlotView } from "./figureDocument";
import { buildFigureSpecFromDocument } from "./figureSpec";
import { defaultPlotView } from "./plotview";
import type { Dataset } from "./types";

const dataset: Dataset = { id: "d1", name: "d.csv", data: { time: [0, 1, 2], values: [[1, 2], [2, 3], [3, 5]], labels: ["a", "b"], units: ["", ""], metadata: {} } };
const make = (panelViews?: Record<string, never>) =>
  createFigureDocument({ id: "f", name: "page", datasetId: "d1", view: { ...defaultPlotView(), xKey: null, yKeys: [0, 1], panelViews } });

describe("a saved figure of an edited page", () => {
  it("carries the panel views in its view", () => {
    const views = { "fig:x@d1": { yLim: [0, 5] } } as unknown as Record<string, never>;
    expect(figureDocumentToPlotView(make(views)).panelViews).toEqual(views);
  });

  it("exports from the Library, unopened, exactly as the same figure without them", () => {
    const views = { "fig:x@d1": { yLim: [0, 5], xAxisLabel: "Q", showGrid: true } } as unknown as Record<string, never>;
    expect(buildFigureSpecFromDocument(make(views), dataset, "p")).toEqual(buildFigureSpecFromDocument(make(), dataset, "p"));
  });
});
