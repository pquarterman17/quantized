// The plot-window half of `parseWorkspace` (moved out of lib/workspace.ts under its 500-line ceiling): the document-backed
// windows, which one is focused, and each window's saved Origin page reference (lib/workspaceWindowPages.ts).

import { withValidLayers } from "./graphLayersSanitize";
import type { OriginFigureEntry } from "./originFigures";
import type { PlotWindow } from "./plotview";
import { parkOldStatWindows } from "./statAxesFile";
import { sanitizeDocumentBackedPlotWindows } from "./windowDocumentPersistence";
import { parseWindowPages, type WindowPageRefs } from "./workspaceWindowPages";
import { migrateSimsWindows } from "./simsViewMigrate";
import type { Dataset } from "./types";

export { migrateSimsFigure } from "./simsViewMigrate"; // a saved Library figure gets the same migration (lib/workspace.ts)

/** The warning for a window whose Exchange X-Y axes had to be turned off (it cannot combine with the graph's other layout). */
export const noExchange = (name: string): string =>
  `${name}: Exchange X and Y axes was turned off (it cannot be combined with this graph's inset, breaks, top axis, extra Y axes or layout)`;

export function parseWorkspaceWindows(
  o: { plotWindows?: unknown; focusedWindowId?: unknown; windowPages?: unknown },
  dsIds: ReadonlySet<string>,
  figures: readonly OriginFigureEntry[],
  warnings: string[],
  viewport?: { width: number; height: number },
  datasets: readonly Dataset[] = [],
): { plotWindows: PlotWindow[]; focusedWindowId: string | null; windowPages: WindowPageRefs | undefined } {
  const parsedWindows = sanitizeDocumentBackedPlotWindows(o.plotWindows, dsIds, warnings, viewport);
  // An older file's statistics window parks its X-Y range and titles (lib/statAxesFile); a SIMS view from before its sparse
  // elements showed markers gets them, its own styling kept (lib/simsViewMigrate).
  const plotWindows = migrateSimsWindows(parkOldStatWindows(parsedWindows.map(withValidLayers)), datasets);
  for (const [i, w] of plotWindows.entries()) {
    if (parsedWindows[i].view.exchangeXY && !w.view.exchangeXY) warnings.push(noExchange(`graph "${w.title || `Graph ${i + 1}`}"`));
  }
  const focusedWindowId =
    typeof o.focusedWindowId === "string" && plotWindows.some((w) => w.id === o.focusedWindowId && w.kind === "plot")
      ? o.focusedWindowId
      : null;
  return { plotWindows, focusedWindowId, windowPages: parseWindowPages(o.windowPages, plotWindows, figures, warnings) };
}
