// The writer of `PlotView.panelViews` (lib/panelViews.ts) and its hygiene. Lazy: only the scoped popups and the page stage
// import it. A write is a view edit, so one undo step restores it (the popup session folds several into one).

import type { SpatialPanel } from "../lib/multipanel";
import { MAX_PANEL_VIEWS } from "../lib/panelViewsSanitize";
import { staleViewKeys, type PanelView, type PanelViews } from "../lib/panelViews";
import { useApp } from "./useApp";

/** Put `view` (or, undefined / empty, nothing) under `key`. Refused, with nothing changed, past the most panels one plot holds. */
export function setPanelView(key: string, view: PanelView | undefined, label: string): { ok: true } | { ok: false; reason: string } {
  const s = useApp.getState();
  const next: PanelViews = { ...(s.panelViews ?? {}) };
  if (view && Object.keys(view).length) {
    if (!(key in next) && Object.keys(next).length >= MAX_PANEL_VIEWS) return { ok: false, reason: `a plot holds the settings of at most ${MAX_PANEL_VIEWS} panels` };
    next[key] = view;
  } else delete next[key];
  s.recordHistory(label);
  useApp.setState({ panelViews: Object.keys(next).length ? next : undefined });
  return { ok: true };
}

/** "Reset this panel": every field back to what the import decoded. Returns whether the panel had anything to reset. */
export function resetPanelView(key: string): boolean {
  const held = useApp.getState().panelViews;
  if (!held || !(key in held)) return false;
  return setPanelView(key, undefined, "reset panel").ok;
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
