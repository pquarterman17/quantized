// Move (or, with copy, copy) one curve of the focused plot window onto another plot window's graph, as ONE undo step.
// The drop is `components/windows/legendMoveDrop.ts`; the context menu's "Move to / Copy to" calls the same function.
//
// The add reuses `appendCurvesTo` (Layer Contents' own path, so a plain dataset's window becomes a live graph exactly as
// "Add curve" always did); the removal is `applyLayerContents` with the curve left out. The add runs FIRST: if it is
// refused (a dependency cycle, a too-large overlay) nothing was taken from the source. The two steps each record an undo
// entry; they are folded into the first, whose snapshot is the state before either.

import { applyCellEdit, channelAt, normalizedCells } from "../lib/panelChannelCells";
import { sameBinding } from "../lib/layerContents";
import { drawnCurves } from "../lib/plotSelectedTogetherRun";
import type { LinkedCurve } from "../lib/types";
import { appendCurvesTo, applyLayerContents } from "./layerContentsApply";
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

/** Fold every history entry pushed after `lastSeq` into the first of them. */
function foldHistory(lastSeq: number): void {
  useApp.setState((s) => {
    const first = s.history.findIndex((e) => e.seq > lastSeq);
    return first < 0 ? {} : { history: s.history.slice(0, first + 1) };
  });
}

/** A panel window's new cell for `curve` (its sheet and channel), right after cell `after` (or last): one undo entry. */
function addPanelCell(windowId: string, curve: LinkedCurve, after: number | null): boolean {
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
    plotWindows: st.plotWindows.map((w) => (w.id === windowId && w.panel ? { ...w, panel: applyCellEdit(w.panel, normalizedCells(ids, channels, origin)) } : w)),
  }));
  return true;
}

/** Take the curve out of the source graph (the focused window's); false when it could not. */
function removeFromSource(sourceWindowId: string, channel: number, curve: LinkedCurve): boolean {
  useApp.getState().focusWindow(sourceWindowId);
  const again = curveOf(sourceWindowId, channel);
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
  const lastSeq = s.history.at(-1)?.seq ?? -1;
  if (toPanel) {
    if (!addPanelCell(targetWindowId, src.curve, cellIndex)) return false;
  } else {
    s.focusWindow(targetWindowId); // the graph to add to is the target's (as for a Library drop on a window)
    if (!appendCurvesTo(target.datasetId!, [src.curve])) {
      useApp.getState().focusWindow(sourceWindowId);
      return false;
    }
  }
  const targetNow = useApp.getState().focusedWindowId ?? targetWindowId; // the add may have rebound the target window to a new live graph
  if (!copy) {
    if (!removeFromSource(sourceWindowId, channel, src.curve)) toast("the curve was added, but could not be taken from its graph", "danger");
    if (!toPanel) useApp.getState().focusWindow(targetNow);
  }
  foldHistory(lastSeq);
  return true;
}
