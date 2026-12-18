// One panel per Y channel (F10). "Panel: grid" / "side by side" / "stacked" over a dataset that plots
// several channels (`dy.csv`: x, A, B of very different scale) used to draw them all on ONE axis in the
// dataset's one cell. A panel window now lists a sheet once per channel it plots, and `panel.cellChannels`
// names the channel each cell draws, keyed by the cell's own key (`cell:<sheet>#<n>`, n = which occurrence
// of the sheet: the same key `PlotWindow.panel.cellViews` uses). Keys follow occurrence order, so a reorder
// that moves the sheet's cells keeps each channel with its cell; removing a sheet drops every cell of it.
// A sheet with one plotted channel (and every window made before this) has no entry: the cell draws what
// the dataset's default view draws, as before. Pure: no store, no React.

import { defaultDenseChannels } from "./plotdata";
import type { Dataset } from "./types";

/** The stored key of cell `n` of sheet `datasetId` (`PlotWindow.panel.cellViews` / `cellChannels`). */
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

/** `ids` with each sheet repeated once per plotted channel (when it has several), and the channel of each repeated cell.
 *  An overlay keeps one entry per sheet: it draws every channel on shared axes by design. */
export function expandChannelCells(
  ids: readonly string[],
  datasets: readonly Dataset[],
  layout: string,
): { datasetIds: string[]; cellChannels?: Record<string, number> } {
  if (layout === "overlay") return { datasetIds: [...ids] };
  const out: string[] = [];
  const channelOf: Record<string, number> = {};
  const seen = new Map<string, number>();
  for (const id of ids) {
    const ds = datasets.find((d) => d.id === id);
    const channels = ds ? defaultDenseChannels(ds.data, null) : [];
    const split = channels.length >= 2;
    for (const ch of split ? channels : [null]) {
      const n = seen.get(id) ?? 0;
      seen.set(id, n + 1);
      out.push(id);
      if (ch !== null) channelOf[cellKey(id, n)] = ch;
    }
  }
  return Object.keys(channelOf).length ? { datasetIds: out, cellChannels: channelOf } : { datasetIds: out };
}

/** How many cells a window made from `ids` in `layout` would hold (the commands' "at least 2" gate). */
export const panelCellCount = (ids: readonly string[], datasets: readonly Dataset[], layout: string): number =>
  expandChannelCells(ids, datasets, layout).datasetIds.length;

/** `cellChannels` without the cells of sheets no longer in `ids`; undefined when none are left. */
export function pruneCellChannels(
  cellChannels: Record<string, number> | undefined,
  ids: readonly string[],
): Record<string, number> | undefined {
  if (!cellChannels) return undefined;
  const live = new Set(cellKeys(ids));
  const kept = Object.fromEntries(Object.entries(cellChannels).filter(([k]) => live.has(k)));
  return Object.keys(kept).length ? kept : undefined;
}

/** A persisted `cellChannels` (the .dwk boundary): only `cell:` keys holding a non-negative integer. */
export function sanitizeCellChannels(v: unknown): Record<string, number> | undefined {
  if (typeof v !== "object" || v === null || Array.isArray(v)) return undefined;
  const kept = Object.fromEntries(
    Object.entries(v).filter(([k, n]) => k.startsWith("cell:") && typeof n === "number" && Number.isInteger(n) && n >= 0),
  ) as Record<string, number>;
  return Object.keys(kept).length ? kept : undefined;
}

/** `panel` listing `datasetIds` instead, with `cellChannels` pruned to the cells that are left. */
export function withPrunedChannels<P extends { cellChannels?: Record<string, number> }>(
  panel: P,
  datasetIds: string[],
): P & { datasetIds: string[] } {
  const { cellChannels, ...rest } = panel;
  const kept = pruneCellChannels(cellChannels, datasetIds);
  return { ...(rest as P), datasetIds, ...(kept ? { cellChannels: kept } : {}) };
}
