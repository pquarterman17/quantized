// Small-angle scattering window: the editable figure over the "→ Library" worksheet (pure).
// A figure document bound to the sheet by id (so the Library holds both, and the figure is
// exported, styled and reopened like any other): data as points, the fit as a line, errors as bars.

import { createFigureDocument, type FigureDocument } from "../../../lib/figureDocument";
import { defaultPlotView, type PlotView } from "../../../lib/plotview";
import type { ErrorBinding } from "../../../lib/errorRoles";
import type { SansFigureLook } from "./sansOutput";

export function sansFigureDocument(id: string, name: string, datasetId: string, look: SansFigureLook, errors: readonly ErrorBinding[]): FigureDocument {
  const view: PlotView = {
    ...defaultPlotView(),
    xKey: null,
    yKeys: look.yKeys,
    xScale: look.xScale,
    yScale: look.yScale,
    xLim: look.xLim,
    yLim: look.yLim ?? null,
    xAxisLabel: look.xLabel,
    yAxisLabel: look.yLabel,
    plotTitle: look.title,
    seriesStyles: look.styles,
    seriesLabels: look.seriesLabels,
    showLegend: look.yKeys.length > 1,
    legendPos: "sw", // the curves start high at low Q and fall: the lower left is the empty corner
  };
  return createFigureDocument({ id, name, datasetId, view, errors });
}
