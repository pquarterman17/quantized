// The view a panel cell starts from: what a single plot window of the same sheet starts from (`datasetViewDefaults`: the error
// bindings, the error columns held back as curves, the first plot's Y1/Y2 split and log Y), with the cell's one channel over it
// when the window is split one panel per channel. A cell used to start from the bare default view, so a bound error column
// ("Err" beside "Signal") drew as a curve of its own (and, split, as a cell of its own) and unlike units shared one axis.
// Pure of React and of the store (this is reached from the workspace-file worker, which cannot load store modules): it reads
// the same lib layers `store/windowDefaults.datasetViewDefaults` does, and panelCellBase.test.ts pins the two to agree.

import { bookDefaultHiddenChannels, errorRoleViewDefaults } from "./errorbars";
import { textAxisFallbackChannel } from "./modeling";
import { defaultDenseChannels } from "./plotdata";
import { defaultPlotView, type PlotView } from "./plotview";
import type { Dataset } from "./types";

const held = new WeakMap<Dataset, PlotView>();

/** The sheet's own default view, as a new graph of it opens. */
function sheetView(ds: Dataset): PlotView {
  let v = held.get(ds);
  if (!v) {
    const layer = errorRoleViewDefaults(ds);
    const hidden = new Set([...layer.hiddenChannels, ...bookDefaultHiddenChannels(ds)]);
    // the first plot picked at import (metadata.first_plot): Y1/Y2 by unit, monitors off, log Y; ignored once the labels differ
    const fp = ds.data.metadata?.first_plot as Record<string, unknown> | undefined;
    const mine = fp && JSON.stringify(fp.of) === JSON.stringify(ds.data.labels) ? fp : undefined;
    const keys = (k: unknown): number[] | null =>
      Array.isArray(k) && k.length > 0 && k.every((c) => Number.isInteger(c) && ds.data.labels[c as number] !== undefined) ? (k as number[]) : null;
    const yKeys = keys(mine?.y);
    const y2Keys = keys(mine?.y2);
    const cols = (yKeys ?? ds.data.labels.map((_, c) => c)).filter((c) => !y2Keys?.includes(c) && !hidden.has(c));
    const log = !!mine?.log && ds.data.values.every((row) => cols.every((c) => !(row[c] <= 0)));
    v = { ...defaultPlotView(), xKey: textAxisFallbackChannel(ds), yKeys, y2Keys, errKeys: layer.errKeys, hiddenChannels: [...hidden].sort((a, b) => a - b), yScale: log ? "log" : "linear" };
    held.set(ds, v);
  }
  return v;
}

/** The view cell of `ds` starts from: the sheet's default view, or (`channel` not null) that one channel on Y1 alone. */
export function cellBaseView(ds: Dataset, channel: number | null = null): PlotView {
  const v = sheetView(ds);
  return channel === null ? v : { ...v, yKeys: [channel], y2Keys: null };
}

/** The curves a sheet's default cell draws, on Y1 then Y2: the single plot's choice, error columns and held-back ones left out. */
export function cellCurves(ds: Dataset | undefined): number[] {
  if (!ds) return [];
  const v = sheetView(ds);
  const off = new Set(v.hiddenChannels);
  const y1 = (v.yKeys ?? defaultDenseChannels(ds.data, v.xKey)).filter((c) => !off.has(c) && !(v.y2Keys ?? []).includes(c));
  return [...y1, ...(v.y2Keys ?? []).filter((c) => !off.has(c))];
}
