// A spatial page's per-panel row windows (ROW_RANGE_CONTRACT 3.6, P2/P3): the setter the panel curve popup calls, and the
// hygiene that drops a window whose panel is gone. Lazy: only the popup and the page stage import it.
// A window is a view edit (`PlotView.panelRowRanges`), so one undo step restores it. An unreadable one is refused, never clamped.

import { keyIsOnSheet, plainRange, staleKeys, type PanelRowRanges } from "../lib/panelRowRanges";
import { resolveRangeLink } from "../lib/rangeLink";
import type { SpatialPanel } from "../lib/multipanel";
import { rowRangeRefusal, type RowRange } from "../lib/rowRange";
import { installRangeLinkSync } from "./rangeLinkSync";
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

/** Make the panel `key` FOLLOW the named range `id` (`rowRange = { named: id }`, as the plot's window does,
 *  `linkPlotRowRange`): its window is whatever the name covers now, so a retarget, a row insert or a delete moves it, and a
 *  range that is deleted or whose rows were replaced refuses (the panel draws no rows, its chip says why) instead of widening.
 *  Refused, with nothing changed, for a range that cannot be read now or that sits on another worksheet than the panel's. */
export function linkPanelRowRange(key: string, id: string): { ok: true } | { ok: false; reason: string } {
  const s = useApp.getState();
  const sheet = s.datasets.filter((d) => keyIsOnSheet(key, d.id)).sort((a, b) => b.id.length - a.id.length)[0];
  if (!sheet) return { ok: false, reason: "the panel's worksheet is not in the project" };
  const link = resolveRangeLink(id, sheet.id, s.namedRanges, s.datasets);
  if (link.refused !== undefined) return { ok: false, reason: link.refused };
  s.recordHistory("panel row range from named range");
  useApp.setState({ panelRowRanges: { ...(s.panelRowRanges ?? {}), [key]: link } });
  installRangeLinkSync();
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
