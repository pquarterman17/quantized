// One panel per Y channel (F10). A panel window holds one cell per entry of `panel.datasetIds`. A sheet that plots several
// channels (`dy.csv`: x, A, B of very different scale) is by default ONE cell drawing them all on one axis; with the window's
// "One panel per channel" option the sheet is listed once per channel and `panel.cellChannels[i]` (parallel to `datasetIds`,
// same length) names the channel cell `i` draws, or null for "the sheet's default curves". The channel is stored WITH the cell
// (by index), so removing or reordering a cell moves its channel with it. A window made from ONE dataset is split by default
// (it was impossible before); a window of several datasets stays one cell per dataset until the option is turned on.
// A window nobody split has no `cellChannels` (omitted when all null). Pure: no store, no React.

import { cellCurves } from "./panelCellBase";
import type { PlotWindow } from "./plotview";
import type { PanelViews } from "./panelViews";
import type { Dataset } from "./types";

/** The stored key of cell `n` of sheet `datasetId` (`PlotWindow.panel.cellViews`). */
export const cellKey = (datasetId: string, n: number): string => `cell:${datasetId}#${n}`;

/** The stored key of every cell of `ids`, by index: the n-th occurrence of a sheet is its `#n`. */
export function cellKeys(ids: readonly string[]): string[] {
  const seen = new Map<string, number>();
  return ids.map((id) => {
    const n = seen.get(id) ?? 0;
    seen.set(id, n + 1);
    return cellKey(id, n);
  });
}

export interface PanelCells {
  datasetIds: string[];
  /** Parallel to `datasetIds`; absent when no cell is bound to one channel. */
  cellChannels?: (number | null)[];
  /** Set by an edit (split, merge, remove, move): which cell of the OLD panel each new cell continues, so its view override
   *  (`panel.cellViews`) follows it (`applyCellEdit`); null = a new cell with none. Never stored. */
  origin?: (number | null)[];
}

/** `cells` with `cellChannels` omitted when every entry is null (a window nobody split). */
export function normalizedCells(datasetIds: string[], channels: readonly (number | null)[], origin?: (number | null)[]): PanelCells {
  const cells: PanelCells = channels.some((c) => c !== null) ? { datasetIds, cellChannels: [...channels] } : { datasetIds };
  return origin ? { ...cells, origin } : cells;
}

/** The channel of cell `i`, or null. */
export const channelAt = (panel: { cellChannels?: readonly (number | null)[] } | undefined, i: number): number | null =>
  panel?.cellChannels?.[i] ?? null;

/** The header of a cell: the sheet's name, and `· channel` when the cell is split to one Y channel. The screen's cell header and the
 *  exported panel's title are both this, so a file reads as the window does. */
export const cellTitleText = (ds: Pick<Dataset, "name" | "data">, channel: number | null): string =>
  channel === null ? ds.name : `${ds.name} · ${ds.data.labels[channel] ?? `ch ${channel + 1}`}`;

export const plotted = (ds: Dataset | undefined): number[] => cellCurves(ds);

/** The window's cells for `ids`: each sheet with several plotted channels listed once per channel. */
export function splitChannelCells(ids: readonly string[], datasets: readonly Dataset[]): PanelCells {
  const out: string[] = [];
  const channels: (number | null)[] = [];
  for (const id of ids) {
    const chs = plotted(datasets.find((d) => d.id === id));
    for (const ch of chs.length >= 2 ? chs : [null]) {
      out.push(id);
      channels.push(ch);
    }
  }
  return normalizedCells(out, channels);
}

/** A new window's cells: split by channel only when it is made from ONE dataset (a row/column/grid of one dataset was
 *  impossible before); several datasets stay one cell each. An overlay is never split (it draws every channel on shared axes). */
export function initialPanelCells(ids: readonly string[], datasets: readonly Dataset[], layout: string): PanelCells {
  return layout !== "overlay" && ids.length === 1 ? splitChannelCells(ids, datasets) : { datasetIds: [...ids] };
}

/** How many cells a window made from `ids` in `layout` starts with (the commands' "at least 2" gate). */
export const panelCellCount = (ids: readonly string[], datasets: readonly Dataset[], layout: string): number =>
  initialPanelCells(ids, datasets, layout).datasetIds.length;

/** The panel holding cells `order` (indices of `panel`'s cells, in the new order), each with its channel. */
const select = (panel: PanelCells, order: readonly number[]): PanelCells =>
  normalizedCells(order.map((i) => panel.datasetIds[i]), order.map((i) => channelAt(panel, i)), [...order]);
const indices = (panel: PanelCells): number[] => panel.datasetIds.map((_, i) => i);

/** The panel without cell `index` only. */
export const removeCell = (panel: PanelCells, index: number): PanelCells => select(panel, indices(panel).filter((i) => i !== index));

/** The panel without the cells of the sheets in `ids` (a removed sheet takes every cell of itself). */
export const withoutSheets = (panel: PanelCells, ids: ReadonlySet<string>): PanelCells =>
  select(panel, indices(panel).filter((i) => !ids.has(panel.datasetIds[i])));

/** Cell `from` moved to slot `to` (a reorder-insert), its channel with it. Out of range or a self-drop: unchanged. */
export function moveCell(panel: PanelCells, from: number, to: number): PanelCells {
  const order = indices(panel);
  if (from === to || !(from in order) || !(to in order)) return panel;
  order.splice(to, 0, ...order.splice(from, 1));
  return select(panel, order);
}

/** A persisted panel's cells (the .dwk boundary): ids that name a live dataset, each with its channel if it is a
 *  non-negative integer; a stale id takes its channel with it. */
export function sanitizePanelCells(rawIds: unknown, rawChannels: unknown, dsIds: ReadonlySet<string>): PanelCells {
  const ids = Array.isArray(rawIds) ? rawIds : [];
  const chans = Array.isArray(rawChannels) ? rawChannels : [];
  const out: string[] = [];
  const channels: (number | null)[] = [];
  ids.forEach((id, i) => {
    if (typeof id !== "string" || !dsIds.has(id)) return;
    const c = chans[i];
    out.push(id);
    channels.push(typeof c === "number" && Number.isInteger(c) && c >= 0 ? c : null);
  });
  return normalizedCells(out, channels);
}

type StoredPanel = NonNullable<PlotWindow["panel"]>;

/** `panel` with the cells of an edit applied: ids and channels replaced, and each cell's view override (`cellViews`, keyed by the
 *  sheet's occurrence number) re-keyed to where its cell now stands, so an override stays with its cell through a move, a remove,
 *  a split and a merge. A cell with no origin (a new one) has none; a removed cell's is dropped. An old file's keys read unchanged. */
export function applyCellEdit(panel: StoredPanel, cells: PanelCells): StoredPanel {
  const { cellChannels: _c, cellViews, ...rest } = panel;
  void _c;
  const { datasetIds, cellChannels, origin } = cells;
  const next: PanelViews = {};
  if (cellViews) {
    const before = cellKeys(panel.datasetIds);
    const after = cellKeys(datasetIds);
    datasetIds.forEach((_, j) => {
      const from = origin ? origin[j] : j;
      const held = from === null || from === undefined ? undefined : cellViews[before[from]];
      if (held) next[after[j]] = held;
    });
  }
  return { ...rest, datasetIds, ...(cellChannels ? { cellChannels } : {}), ...(Object.keys(next).length ? { cellViews: next } : {}) };
}
