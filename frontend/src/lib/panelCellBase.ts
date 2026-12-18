// The curves a panel cell starts from: what a single plot window of the same sheet starts from (`datasetViewDefaults`: the error
// bindings, the error columns held back as curves, the first plot's Y1/Y2 split). A cell used to start from the bare default view, so a
// bound error column ("Err" beside "Signal") drew as a curve of its own (and, split, as a cell of its own) and unlike units shared one axis.
// This is the part the always-loaded store needs (how many cells a new window starts with); the rest of the view (log Y, the cell's one
// channel) is lib/panelCellView.ts, loaded with the panel window. Pure of React and of the store (the workspace-file worker reaches it);
// panelCellBase.test.ts pins it to `store/windowDefaults.datasetViewDefaults`.

import { textAxisFallbackChannel } from "./modeling";
import { defaultDenseChannels } from "./plotdata";
import { bookErrorLayer, firstPlotPick, pickKeys } from "./sheetDefaults";
import type { Dataset } from "./types";

export interface SheetCurves {
  xKey: number | null;
  yKeys: number[] | null;
  y2Keys: number[] | null;
  errKeys: Record<number, number>;
  hidden: number[];
  /** The first plot's pick (metadata.first_plot) while it still names these labels. */
  pick?: Record<string, unknown>;
}

const held = new WeakMap<Dataset, SheetCurves>();

/** The sheet's default curves, as a new graph of it opens. */
export function sheetCurves(ds: Dataset): SheetCurves {
  let v = held.get(ds);
  if (!v) {
    const layer = bookErrorLayer(ds), mine = firstPlotPick(ds);
    held.set(ds, (v = { xKey: textAxisFallbackChannel(ds), yKeys: pickKeys(ds, mine?.y) ?? null, y2Keys: pickKeys(ds, mine?.y2) ?? null, errKeys: layer.errKeys, hidden: layer.hiddenChannels, pick: mine }));
  }
  return v;
}

/** The curves a sheet's default cell draws, on Y1 then Y2: the single plot's choice, error columns and held-back ones left out. */
export function cellCurves(ds: Dataset | undefined): number[] {
  if (!ds) return [];
  const v = sheetCurves(ds);
  const off = new Set(v.hidden);
  const y1 = (v.yKeys ?? defaultDenseChannels(ds.data, v.xKey)).filter((c) => !off.has(c) && !v.y2Keys?.includes(c));
  return [...y1, ...(v.y2Keys ?? []).filter((c) => !off.has(c))];
}
