// Move (or, with copy, copy) one curve of the focused plot window onto another plot window's graph, as ONE undo step.
// The drop is `store/legendMoveDrop.ts`; the context menu's "Move to / Copy to" calls the same function.
//
// The add reuses `appendCurvesTo` (Layer Contents' own path, so a plain dataset's window becomes a live graph exactly as
// "Add curve" always did); the removal is `applyLayerContents` with the curve left out. The add runs FIRST: if it is
// refused (a dependency cycle, a too-large overlay) nothing was taken from the source. The two steps each record an undo
// entry; they are folded into the first, whose snapshot is the state before either.

import { applyCellEdit, cellKeys, channelAt, normalizedCells, plotted } from "../lib/panelChannelCells";
import { PANEL_STYLE_KEYS, type PanelStyle } from "../lib/panelViews";
import { sameBinding } from "../lib/layerContents";
import { drawnCurves } from "../lib/plotSelectedTogetherRun";
import type { LinkedCurve } from "../lib/types";
import { SERIES_VARS } from "../lib/seriesStyleCycle";
import type { SeriesStyle } from "../lib/types";
import { appendCurvesTo, applyLayerContents, layerCurvesOf } from "./layerContentsApply";
import { foldHistory } from "./foldHistory";
import { toast } from "./toasts";
import { useApp } from "./useApp";

/** The curve the focused window draws for `channel`, and the graph's full curve list. */
function curveOf(windowId: string, channel: number): { graphId: string; curves: LinkedCurve[]; curve: LinkedCurve | undefined } | null {
  const s = useApp.getState();
  const win = s.plotWindows.find((w) => w.id === windowId);
  const ds = win?.datasetId ? s.datasets.find((d) => d.id === win.datasetId) : undefined;
  if (!win || !ds || s.focusedWindowId !== windowId) return null;
  const curves = ds.linkedCurves ? [...ds.linkedCurves] : drawnCurves(ds);
  return { graphId: ds.id, curves, curve: ds.linkedCurves ? curves[channel] : curves.find((c) => c.yKey === channel) };
}

/** The colour the curve draws in now (an explicit override, else its palette slot), and its whole style. */
function lookOf(channel: number, position: number): { style: SeriesStyle | undefined; color: string } {
  const style = useApp.getState().seriesStyles[channel];
  return { style, color: style?.color ?? SERIES_VARS[position % SERIES_VARS.length] };
}

/** Give the curve just added to the focused (target) graph the look it had in its source: its style and colour, unless a
 *  curve already there draws that exact colour, in which case the next palette colour no curve there uses (as Origin does). */
function carryLook(look: { style: SeriesStyle | undefined; color: string }): void {
  const s = useApp.getState();
  const curves = s.activeId ? layerCurvesOf(s, s.activeId) : [];
  const at = curves.length - 1;
  if (at < 0) return;
  const used = new Set(curves.slice(0, -1).map((_c, j) => (s.seriesStyles[j]?.color ?? SERIES_VARS[j % SERIES_VARS.length]).toLowerCase()));
  const color = used.has(look.color.toLowerCase()) ? (SERIES_VARS.find((v) => !used.has(v)) ?? look.color) : look.color;
  s.setSeriesStyle(at, { ...look.style, color });
}

/** A panel window's new cell for `curve` (its sheet and channel), right after cell `after` (or last): one undo entry. The cell
 *  draws the curve as the source did (its colour and style, as for a plot window's graph); a fresh cell holds only that curve, so
 *  no colour in it can clash. Returns false when it could not be added. */
function addPanelCell(windowId: string, curve: LinkedCurve, after: number | null, look: { style: SeriesStyle | undefined; color: string }): boolean {
  const s = useApp.getState();
  const panel = s.plotWindows.find((w) => w.id === windowId)?.panel;
  if (!panel || !s.datasets.some((d) => d.id === curve.datasetId)) return false;
  const at = after === null || after < 0 || after >= panel.datasetIds.length ? panel.datasetIds.length : after + 1;
  const ids = [...panel.datasetIds];
  const channels = ids.map((_, i) => channelAt(panel, i));
  const origin: (number | null)[] = ids.map((_, i) => i);
  ids.splice(at, 0, curve.datasetId);
  channels.splice(at, 0, curve.yKey);
  origin.splice(at, 0, null);
  s.recordHistory("add curve to panel");
  useApp.setState((st) => ({
    plotWindows: st.plotWindows.map((w) => {
      if (w.id !== windowId || !w.panel) return w;
      const edited = applyCellEdit(w.panel, normalizedCells(ids, channels, origin));
      const own = Object.fromEntries(PANEL_STYLE_KEYS.flatMap((k) => (look.style?.[k] !== undefined ? [[k, look.style[k]]] : []))) as PanelStyle;
      const key = cellKeys(ids)[at];
      return { ...w, panel: { ...edited, cellViews: { ...edited.cellViews, [key]: { ...edited.cellViews?.[key], seriesStyles: { [curve.yKey]: { ...own, color: look.color } } } } } };
    }),
  }));
  return true;
}

/** Take the curve out of the source graph (the focused window's); false when it could not. */
function removeFromSource(sourceWindowId: string, channel: number, curve: LinkedCurve): boolean {
  useApp.getState().focusWindow(sourceWindowId);
  const again = curveOf(sourceWindowId, channel);
  if (again) { // the curves left behind keep the colour they draw in now (a palette slot is by position, which the removal shifts)
    const linked = !!useApp.getState().datasets.find((d) => d.id === again.graphId)?.linkedCurves;
    again.curves.forEach((c, pos) => {
      const ch = linked ? pos : c.yKey;
      if (!sameBinding(c, curve) && !useApp.getState().seriesStyles[ch]?.color) useApp.getState().setSeriesStyle(ch, { color: SERIES_VARS[pos % SERIES_VARS.length] });
    });
  }
  const rows = again ? again.curves.filter((c) => !sameBinding(c, curve)).map((c) => ({ curve: c, from: again.curves.indexOf(c) })) : [];
  return !!again && rows.length === again.curves.length - 1 && applyLayerContents(again.graphId, rows);
}

/** Move (or copy) the curve of `channel` in the focused window `sourceWindowId` to `targetWindowId`: a plot window's graph
 *  gains it as a curve; a panel window gains a cell for it after cell `cellIndex` (last when absent).
 *  Returns true when it reached the target (and, for a move, left the source). */
export async function moveOrCopyCurve(sourceWindowId: string, channel: number, targetWindowId: string, copy: boolean, cellIndex: number | null = null): Promise<boolean> {
  const src = curveOf(sourceWindowId, channel);
  const s = useApp.getState();
  const target = s.plotWindows.find((w) => w.id === targetWindowId);
  if (!src?.curve || !target || target.id === sourceWindowId) return false;
  const toPanel = target.kind === "panel" && !!target.panel;
  if (!toPanel && (target.kind !== "plot" || !target.datasetId)) return false;
  if (!copy && src.curves.length < 2) {
    toast("can't move the only curve of a graph: copy it instead, or add another curve first", "danger");
    return false;
  }
  if (toPanel && cellIndex !== null) {
    // A cell draws one sheet. Dropped on a cell that already draws this very curve (its sheet's own plotted channels), there
    // is nothing to add: say so, and take nothing from the source.
    const panel = target.panel!;
    const sheet = s.datasets.find((d) => d.id === panel.datasetIds[cellIndex]);
    if (sheet && sheet.id === src.curve.datasetId && channelAt(panel, cellIndex) === null && plotted(sheet).includes(src.curve.yKey)) {
      toast("that curve is already drawn in this panel", "info");
      return false;
    }
  }
  const lastSeq = s.history.at(-1)?.seq ?? -1;
  const look = lookOf(channel, src.curves.indexOf(src.curve));
  if (toPanel) {
    if (!addPanelCell(targetWindowId, src.curve, cellIndex, look)) return false;
  } else {
    s.focusWindow(targetWindowId); // the graph to add to is the target's (as for a Library drop on a window)
    if (!appendCurvesTo(target.datasetId!, [src.curve])) {
      useApp.getState().focusWindow(sourceWindowId);
      return false;
    }
    carryLook(look);
  }
  const targetNow = useApp.getState().focusedWindowId ?? targetWindowId; // the add may have rebound the target window to a new live graph
  if (!copy) {
    if (!removeFromSource(sourceWindowId, channel, src.curve)) toast("the curve was added, but could not be taken from its graph", "danger");
    if (!toPanel) useApp.getState().focusWindow(targetNow);
  }
  foldHistory(lastSeq);
  return true;
}
