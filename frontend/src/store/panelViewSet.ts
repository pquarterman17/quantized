// The writer of `PlotView.panelViews` (lib/panelViews.ts) and its hygiene. Lazy: only the scoped popups and the page stage
// import it. A write is a view edit, so one undo step restores it (the popup session folds several into one).

import type { SpatialPanel } from "../lib/multipanel";
import { panelRangeKey } from "../lib/panelKey";
import { cellPanelViews, parseCellPanelKey } from "../lib/panelCells";
import { MAX_PANEL_VIEWS } from "../lib/panelViewsSanitize";
import { staleViewKeys, type PanelView, type PanelViews } from "../lib/panelViews";
import { useApp } from "./useApp";

/** Put each view of `entries` (an undefined or empty one: nothing) under its key, as ONE undo step. Refused, with nothing changed,
 *  past the most panels one plot holds. */
/** The views `key` is held in: the plot's, or (a cell of a panel window) that window's, under each cell panel's own key. */
function heldViews(key: string): PanelViews {
  const s = useApp.getState();
  const cell = parseCellPanelKey(key);
  const win = cell ? s.plotWindows.find((w) => w.id === cell.winId) : undefined;
  return (win ? cellPanelViews(win) : s.panelViews) ?? {};
}

/** The same write for the cells of one panel window: each key is a cell panel's key, stored under its cell key (lib/panelCells.ts). */
function setCellViews(winId: string, entries: Record<string, PanelView | undefined>, label: string): { ok: true } | { ok: false; reason: string } {
  const s = useApp.getState();
  const win = s.plotWindows.find((w) => w.id === winId && w.kind === "panel" && w.panel);
  if (!win?.panel) return { ok: false, reason: "this window is no longer open" };
  const next: PanelViews = { ...(win.panel.cellViews ?? {}) };
  for (const [key, view] of Object.entries(entries)) {
    const cell = parseCellPanelKey(key)?.cell;
    if (!cell) continue;
    if (view && Object.keys(view).length) {
      if (!(cell in next) && Object.keys(next).length >= MAX_PANEL_VIEWS) return { ok: false, reason: `a window holds the settings of at most ${MAX_PANEL_VIEWS} cells` };
      next[cell] = view;
    } else delete next[cell];
  }
  s.recordHistory(label);
  useApp.setState((st) => ({
    plotWindows: st.plotWindows.map((w) => {
      if (w.id !== winId || !w.panel) return w;
      const { cellViews: _old, ...panel } = w.panel;
      void _old;
      return { ...w, panel: Object.keys(next).length ? { ...panel, cellViews: next } : panel };
    }),
  }));
  return { ok: true };
}

export function setPanelViews(entries: Record<string, PanelView | undefined>, label: string): { ok: true } | { ok: false; reason: string } {
  const cellWin = Object.keys(entries).map((k) => parseCellPanelKey(k)?.winId).find((id) => id !== undefined);
  if (cellWin !== undefined) return setCellViews(cellWin, entries, label);
  const s = useApp.getState();
  const next: PanelViews = { ...(s.panelViews ?? {}) };
  for (const [key, view] of Object.entries(entries)) {
    if (view && Object.keys(view).length) {
      if (!(key in next) && Object.keys(next).length >= MAX_PANEL_VIEWS) return { ok: false, reason: `a graph holds the settings of at most ${MAX_PANEL_VIEWS} panels` };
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
  const held = heldViews(key);
  const entries: Record<string, PanelView | undefined> = {};
  if (key in held) entries[key] = undefined;
  for (const k of sharing) {
    const v = held[k];
    if (!v || (v.xLim === undefined && v.xLog === undefined && v.xStep === undefined && !v.links?.x)) continue;
    const { xLim: _a, xLog: _b, xStep: _c, links, ...rest } = v;
    void _a; void _b; void _c;
    const { x: _x, ...ylink } = links ?? {};
    void _x;
    entries[k] = Object.keys(ylink).length ? { ...rest, links: ylink } : rest;
  }
  return Object.keys(entries).length > 0 && setPanelViews(entries, "reset panel").ok;
}

/** "Reset all panels": every panel of every page of this plot back to its import, one undo step. Returns how many panels had settings. */
export function resetAllPanelViews(key?: string): number {
  const s = useApp.getState();
  const cell = key ? parseCellPanelKey(key) : null;
  if (cell) {
    const held = Object.keys(heldViews(key!));
    return held.length && setCellViews(cell.winId, Object.fromEntries(held.map((k) => [k, undefined])), "reset all panels").ok ? held.length : 0;
  }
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
  const next = { ...s.panelViews };
  for (const key of stale) delete next[key];
  // A link whose source is not a panel of the page any more (deleted, rebound to another sheet, a re-imported page) is broken: it goes,
  // and the panel keeps its own range, never a copy that no longer follows anything.
  const here = new Set(panels.map(panelRangeKey));
  let broken = 0;
  for (const [key, v] of Object.entries(next)) {
    if (!here.has(key) || !v.links) continue;
    const links = { ...v.links };
    for (const a of ["x", "y"] as const) {
      if (!links[a] || here.has(links[a]!.to)) continue;
      delete links[a];
      broken++;
    }
    if (Object.keys(links).length === Object.keys(v.links).length) continue;
    const { links: _l, ...rest } = v;
    void _l;
    if (Object.keys(links).length) next[key] = { ...rest, links };
    else if (Object.keys(rest).length) next[key] = rest;
    else delete next[key];
  }
  if (!stale.length && !broken) return;
  useApp.setState({ panelViews: Object.keys(next).length ? next : undefined });
  const say = [
    stale.length ? `${stale.length} panel setting${stale.length === 1 ? " was" : "s were"} dropped: ${stale.length === 1 ? "its panel is" : "their panels are"} no longer in the project` : "",
    broken ? `${broken} axis link${broken === 1 ? " was" : "s were"} broken: the panel ${broken === 1 ? "it" : "they"} followed is no longer on the page` : "",
  ].filter(Boolean);
  s.setStatus(say.join("; "));
}
