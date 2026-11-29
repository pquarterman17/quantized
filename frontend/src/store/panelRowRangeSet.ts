// A spatial page's per-panel row windows (ROW_RANGE_CONTRACT 3.6, P2/P3): the setter the panel curve popup calls, and the
// hygiene that drops a window whose panel is gone. Lazy: only the popup and the page stage import it.
// A window is a view edit (`PlotView.panelRowRanges`), so one undo step restores it. An unreadable one is refused, never clamped.

import { plainRange, staleKeys, type PanelRowRanges } from "../lib/panelRowRanges";
import type { SpatialPanel } from "../lib/multipanel";
import { rowRangeRefusal, type RowRange } from "../lib/rowRange";
import { useApp } from "./useApp";

/** Set (or, with null, clear) the window of the panel `key` of the sheet that holds `rows` rows. Returns why it was refused. */
export function setPanelRowRange(key: string, range: RowRange | null, rows: number): { ok: true } | { ok: false; reason: string } {
  const next: PanelRowRanges = { ...(useApp.getState().panelRowRanges ?? {}) };
  if (range) {
    const plain = plainRange(range);
    const why = rowRangeRefusal(plain, rows);
    if (why) return { ok: false, reason: why };
    next[key] = plain;
  } else delete next[key];
  useApp.getState().recordHistory(range ? "panel row range" : "clear panel row range");
  useApp.setState({ panelRowRanges: Object.keys(next).length ? next : undefined });
  return { ok: true };
}

/** Drop every window whose key names no panel of `panels` (P3: never attached by position to another panel), and say so. */
export function dropStalePanelRanges(panels: readonly SpatialPanel[]): void {
  const held = useApp.getState().panelRowRanges;
  const stale = staleKeys(held, panels);
  if (!stale.length) return;
  const next = { ...held };
  for (const key of stale) delete next[key];
  useApp.setState({ panelRowRanges: Object.keys(next).length ? next : undefined });
  useApp.getState().setStatus(`${stale.length} panel row range${stale.length === 1 ? " was" : "s were"} dropped: ${stale.length === 1 ? "its panel is" : "their panels are"} no longer on this page`);
}
