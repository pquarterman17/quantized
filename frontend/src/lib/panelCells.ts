// The cells of a panel window (row, column, grid) with settings of their own (docs/panels_own_contract.md, step 5).
//
// A cell is one dataset drawn by its default view; what the user changed on it is `PlotWindow.panel.cellViews[cell:<datasetId>#<n>]`
// (`n` = which occurrence of that sheet in `panel.datasetIds`: a sheet may be dropped on a window twice), the same `PanelView` record an
// imported page's panel holds. So the popups of a page panel (Axis, curve) open on a cell unchanged: this module shows a cell to them as
// a panel of a page, a `SpatialPanel` that carries no range of its own (NaN = autoscale), keyed `fig:wcell:<window id>:<cell>@<sheet>`.
// ONE function, `cellPlotView`, turns the resolved cell into the `PlotView` fields the screen's viewport reads AND the figure document the
// export builds its request from, so the two cannot disagree. Pure: no store, no React.

import { defaultPlotView, type PlotView, type PlotWindow } from "./plotview";
import { defaultDenseChannels } from "./plotdata";
import { panelGridShape } from "./panelwindow";
import { cellKeys } from "./panelChannelCells";
import type { SpatialPanel } from "./multipanel";
import { panelRangeKey } from "./panelKey";
import { resolveSpatialViews, type PanelViews } from "./panelViews";
import { BLANK_TITLE } from "./sharedAxisTitle";
import type { Dataset, SeriesStyle } from "./types";

const PREFIX = "wcell:";

export { cellKey, cellKeys } from "./panelChannelCells";

/** The key a scoped popup carries for cell `key` of window `winId`; it is the panel key of the cell's panel (`panelRangeKey`). */
export const cellPanelKey = (winId: string, key: string): string => `fig:${PREFIX}${winId}:${key.slice(5)}@${key.slice(5, key.lastIndexOf("#"))}`;

/** Which cell of which window a scoped popup's key names; null for a panel of an imported page. */
export function parseCellPanelKey(panelKey: string): { winId: string; cell: string } | null {
  if (!panelKey.startsWith(`fig:${PREFIX}`)) return null;
  const at = panelKey.lastIndexOf("@");
  const rest = panelKey.slice(4 + PREFIX.length, at < 0 ? undefined : at);
  const colon = rest.indexOf(":");
  return colon < 1 || at < 0 ? null : { winId: rest.slice(0, colon), cell: `cell:${rest.slice(colon + 1)}` };
}

/** The one Y channel cell `key` draws (lib/panelChannelCells.ts), or null: it draws the sheet's default curves. */
export const channelOf = (win: Pick<PlotWindow, "panel">, key: string): number | null => win.panel?.cellChannels?.[key] ?? null;

/** The channel of each live cell of the window, in cell order (null: the sheet's default curves). */
export function cellChannelList(win: Pick<PlotWindow, "panel">, datasets: readonly Dataset[]): (number | null)[] {
  const ids = win.panel?.datasetIds ?? [];
  const keys = cellKeys(ids);
  return ids.flatMap((id, i) => (datasets.some((d) => d.id === id) ? [channelOf(win, keys[i])] : []));
}

/** The panel window's cells as panels of a page: row and column from its layout, the sheet's default curves, no range of its own. */
export function cellPanels(win: Pick<PlotWindow, "id" | "panel">, datasets: readonly Dataset[]): SpatialPanel[] {
  const ids = win.panel?.datasetIds ?? [];
  const keys = cellKeys(ids);
  const live = ids.flatMap((id, i) => (datasets.some((d) => d.id === id) ? [i] : []));
  const { cols } = panelGridShape(win.panel?.layout ?? "grid", live.length);
  return live.map((i, k) => {
    const ds = datasets.find((d) => d.id === ids[i])!;
    return {
      sourceFigureIds: [`${PREFIX}${win.id}:${keys[i].slice(5)}`],
      datasetId: ds.id, xKey: null, yKeys: channelOf(win, keys[i]) === null ? defaultDenseChannels(ds.data, null) : [channelOf(win, keys[i])!],
      xLim: [NaN, NaN], yLim: [NaN, NaN], xLog: false, yLog: false,
      row: Math.floor(k / cols), col: k % cols,
    };
  });
}

/** The window's stored views as the page-panel views the popups read: keyed by each cell panel's own key. */
export function cellPanelViews(win: Pick<PlotWindow, "id" | "panel">): PanelViews | undefined {
  const held = win.panel?.cellViews;
  if (!held) return undefined;
  const out: PanelViews = {};
  for (const k of Object.keys(held)) out[cellPanelKey(win.id, k)] = held[k];
  return Object.keys(out).length ? out : undefined;
}

/** The cells' panels with their views over them (an untouched window: the very same panels). */
export function resolvedCells(win: Pick<PlotWindow, "id" | "panel">, datasets: readonly Dataset[]): { panels: SpatialPanel[]; shown: readonly SpatialPanel[]; keys: string[] } {
  const panels = cellPanels(win, datasets);
  return { panels, shown: resolveSpatialViews(panels, cellPanelViews(win)), keys: panels.map(panelRangeKey) };
}

const finite = (lim: readonly [number, number]): [number, number] | null => (Number.isFinite(lim[0]) && Number.isFinite(lim[1]) ? [lim[0], lim[1]] : null);

/** One resolved cell as the `PlotView` its viewport draws and its export is built from: the default view with what the cell overrides. */
export function cellPlotView(p: SpatialPanel, base: PlotView = defaultPlotView()): PlotView {
  const blank = (t: string | null | undefined): string => (t === null ? BLANK_TITLE : t ?? "");
  return {
    ...base,
    xLim: finite(p.xLim), yLim: finite(p.yLim),
    xScale: p.xLog ? "log" : base.xScale, yScale: p.yLog ? "log" : base.yScale,
    xStep: p.xStep ?? null, yStep: p.yStep ?? null,
    xFmt: { ...base.xFmt, ...p.fmt?.x }, yFmt: { ...base.yFmt, ...p.fmt?.y },
    ...(p.xAxisLabel !== undefined ? { xAxisLabel: blank(p.xAxisLabel) } : {}),
    ...(p.yAxisLabel !== undefined ? { yAxisLabel: p.yAxisLabel } : {}),
    showGrid: p.showGrid ?? base.showGrid,
    seriesStyles: (p.seriesStyles ?? base.seriesStyles) as Record<number, SeriesStyle>,
    seriesLabels: p.seriesLabels ?? base.seriesLabels,
    ...(p.frame ? { plotFrame: p.frame } : {}),
  };
}
