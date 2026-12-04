// A saved window in statistics mode and the settings its file means for the statistics plot.
//
// Until the statistics plot read the window's range, step and typed titles, a window saved in `statMode` still carried
// whatever the X-Y plot had in those six fields (a zoom, "Field (Oe)"). Two rules keep those files right, both ONLY on
// the workspace file's path (a template, Copy format, an undo snapshot and a duplicated window never come through here):
//   * the WRITER marks every saved window in statistics mode: `axesParked` is always in the file for it (`{}` when
//     nothing is parked), meaning "the six fields beside it are the statistics plot's own";
//   * the LOADER, for a window in statistics mode with NO `axesParked`, reads an older file: it parks those six fields
//     (they were the X-Y plot's) and leaves the live ones blank, so the statistics plot draws as it always did and the
//     switch back to X-Y gives the zoom and titles back.

import { figureDocumentToPlotView, updateFigureDocumentFromPlotView } from "./figureDocument";
import type { PlotView, PlotWindow } from "./plotview";

const BLANK = { xLim: null, yLim: null, xStep: null, yStep: null, xAxisLabel: "", yAxisLabel: "" };

/** `window` with its plot view replaced through `edit` (null = leave it), in the view and in its document. */
function editView(window: PlotWindow, edit: (view: PlotView) => PlotView | null): PlotWindow {
  if (window.kind !== "plot") return window;
  const view = window.document ? figureDocumentToPlotView(window.document) : window.view;
  if (!view.statMode || view.axesParked !== undefined) return window;
  const next = edit(view);
  if (!next) return window;
  const document = window.document
    ? updateFigureDocumentFromPlotView(window.document, { view: next, name: window.title, datasetId: window.datasetId })
    : undefined;
  return { ...window, view: document ? figureDocumentToPlotView(document) : next, ...(document ? { document } : {}) };
}

/** The writer's rule: a window in statistics mode always carries `axesParked`. */
export function markStatWindows(windows: PlotWindow[]): PlotWindow[] {
  return windows.map((w) => editView(w, (v) => ({ ...v, axesParked: {} })));
}

/** The loader's rule: an older file's statistics window parks the six fields it had. */
export function parkOldStatWindows(windows: PlotWindow[]): PlotWindow[] {
  return windows.map((w) =>
    editView(w, (v) => {
      const { xLim, yLim, xStep, yStep, xAxisLabel, yAxisLabel } = v;
      const here = { xLim, yLim, xStep, yStep, xAxisLabel, yAxisLabel };
      const nothing = JSON.stringify(here) === JSON.stringify(BLANK);
      return { ...v, ...BLANK, axesParked: nothing ? {} : here };
    }),
  );
}
