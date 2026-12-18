// The view a panel cell starts from: the sheet's default view (lib/panelCellBase.ts), or (`channel` not null) that one channel on Y1 alone.
// Loaded with the panel window, not by the always-loaded store.

import { sheetCurves } from "./panelCellBase";
import { defaultPlotView, type PlotView } from "./plotview";
import type { Dataset } from "./types";

const held = new WeakMap<Dataset, PlotView>();

export function cellBaseView(ds: Dataset, channel: number | null = null): PlotView {
  let v = held.get(ds);
  if (!v) {
    const c = sheetCurves(ds);
    // log Y when the first plot picked it and every drawn Y1 value is still positive (windowDefaults re-validates the same way)
    const cols = (c.yKeys ?? ds.data.labels.map((_, i) => i)).filter((i) => !c.y2Keys?.includes(i) && !c.hidden.includes(i));
    const log = !!c.pick?.log && ds.data.values.every((row) => cols.every((i) => !(row[i] <= 0)));
    held.set(ds, (v = { ...defaultPlotView(), xKey: c.xKey, yKeys: c.yKeys, y2Keys: c.y2Keys, errKeys: c.errKeys, hiddenChannels: c.hidden, yScale: log ? "log" : "linear" }));
  }
  return channel === null ? v : { ...v, yKeys: [channel], y2Keys: null };
}
