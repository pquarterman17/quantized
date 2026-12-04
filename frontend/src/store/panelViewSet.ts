// The writer of `PlotView.panelViews` (lib/panelViews.ts) and its hygiene. Lazy: only the scoped popups and the page stage
// import it. A write is a view edit, so one undo step restores it (the popup session folds several into one).

import type { SpatialPanel } from "../lib/multipanel";
import { MAX_PANEL_VIEWS } from "../lib/panelViewsSanitize";
import { staleViewKeys, type PanelView, type PanelViews } from "../lib/panelViews";
import { useApp } from "./useApp";

/** Put each view of `entries` (an undefined or empty one: nothing) under its key, as ONE undo step. Refused, with nothing changed,
 *  past the most panels one plot holds. */
export function setPanelViews(entries: Record<string, PanelView | undefined>, label: string): { ok: true } | { ok: false; reason: string } {
  const s = useApp.getState();
  const next: PanelViews = { ...(s.panelViews ?? {}) };
  for (const [key, view] of Object.entries(entries)) {
    if (view && Object.keys(view).length) {
      if (!(key in next) && Object.keys(next).length >= MAX_PANEL_VIEWS) return { ok: false, reason: `a plot holds the settings of at most ${MAX_PANEL_VIEWS} panels` };
      next[key] = view;
    } else delete next[key];
  }
  s.recordHistory(label);
  useApp.setState({ panelViews: Object.keys(next).length ? next : undefined });
  return { ok: true };
}

export const setPanelView = (key: string, view: PanelView | undefined, label: string) => setPanelViews({ [key]: view }, label);

/** "Reset this panel": every field back to what the import decoded. `sharing` are the other panels that draw this panel's X axis
 *  as one: their X range, scale and step go back too, or the axis under the run would no longer fit the panels above it.
 *  Returns whether anything was reset. */
export function resetPanelView(key: string, sharing: readonly string[] = []): boolean {
  const held = useApp.getState().panelViews ?? {};
  const entries: Record<string, PanelView | undefined> = {};
  if (key in held) entries[key] = undefined;
  for (const k of sharing) {
    const v = held[k];
    if (!v || (v.xLim === undefined && v.xLog === undefined && v.xStep === undefined)) continue;
    const { xLim: _a, xLog: _b, xStep: _c, ...rest } = v;
    void _a; void _b; void _c;
    entries[k] = rest;
  }
  return Object.keys(entries).length > 0 && setPanelViews(entries, "reset panel").ok;
}

/** "Reset all panels": every panel of every page of this plot back to its import, one undo step. Returns how many panels had settings. */
export function resetAllPanelViews(): number {
  const s = useApp.getState();
  const n = Object.keys(s.panelViews ?? {}).length;
  if (!n) return 0;
  s.recordHistory("reset all panels");
  useApp.setState({ panelViews: undefined });
  return n;
}

/** Drop the views whose panel is gone for good (its figure entry or sheet left the project, or the panel is bound to another
 *  sheet), and say so. A page that is merely not shown keeps its views: they apply again when it returns. */
export function dropStalePanelViews(panels: readonly SpatialPanel[]): void {
  const s = useApp.getState();
  if (!s.panelViews) return;
  const stale = staleViewKeys(s.panelViews, { figureIds: new Set(s.originFigures.map((f) => f.id)), datasetIds: new Set(s.datasets.map((d) => d.id)) }, panels);
  if (!stale.length) return;
  const next = { ...s.panelViews };
  for (const key of stale) delete next[key];
  useApp.setState({ panelViews: Object.keys(next).length ? next : undefined });
  s.setStatus(`${stale.length} panel setting${stale.length === 1 ? " was" : "s were"} dropped: ${stale.length === 1 ? "its panel is" : "their panels are"} no longer in the project`);
}
