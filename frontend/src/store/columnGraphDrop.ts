// Worksheet column(s) dropped onto a GRAPH (Origin's drag a column onto a
// plot): the columns join it as new Y curves (a band on the stage's edge picks
// Y2, or sets X). Loaded on drop (components/Stage/graphDrop.ts).
//
//  - the graph is a plain view of THIS sheet: the channels join its view
//    (resolveAxisDrop, the rules the Channels card and chip drags already use);
//  - a live graph, or another sheet's columns: each column becomes a linked
//    curve against its own sheet's X (store/layerContentsApply, the path a
//    Library dataset drop takes), so a plain graph becomes a live one.
// One undo step per drop, and a toast with an Undo button. Also here: the OS
// files dropped on a graph window, once imported, join its graph.

import { defaultDenseChannels } from "../lib/plotdata";
import { resolveAxisDrop, type AxisAssignment, type AxisZone } from "../lib/dragaxis";
import { confirmLargeOverlay } from "../lib/overlayRowWarning";
import { is2DMap } from "../lib/mapdata";
import { snapshotView } from "../lib/plotview";
import { linkedGraphYTitle } from "../lib/linkedCurves";
import { curveX } from "../lib/perSeriesX";
import { displayedWindowTitle } from "../lib/plotWindows";
import type { Dataset, LinkedCurve } from "../lib/types";
import { addDatasetsToGraph, addDroppedToGraph, appendCurvesTo, layerCurvesOf } from "./layerContentsApply";
import { bindDroppedErrors, noteErrorCurves } from "./columnErrorDrop";
import { toast } from "./toasts";
import { useApp, type AppState } from "./useApp";
import { analysisResultReset } from "./windowFocus";

export interface ColumnDragPayload { datasetId: string; cols: number[] }

/** The payload `raw` carries (null for anything that is not ours). */
export function decodeColumns(raw: string): ColumnDragPayload | null {
  try {
    const v = JSON.parse(raw) as Partial<ColumnDragPayload> | null;
    if (typeof v?.datasetId === "string" && Array.isArray(v.cols) && v.cols.every((c) => Number.isInteger(c))) return { datasetId: v.datasetId, cols: v.cols };
  } catch {
    // not ours
  }
  return null;
}

/** Fold every history entry recorded after `seq` into one undo step named `label`. */
function foldSince(seq: number, label: string): void {
  useApp.setState((s) => {
    const i = s.history.findIndex((e) => e.seq > seq);
    return i < 0 ? {} : { history: [...s.history.slice(0, i), { ...s.history[i], label }] };
  });
}

/** Run `fn` so every history entry it records folds into one undo step. */
function oneUndoStep<T>(label: string, fn: () => T): T {
  const before = useApp.getState().history.at(-1)?.seq ?? -1;
  const out = fn();
  foldSince(before, label);
  return out;
}

/** The trace look (line or scatter, marker shape and size -- never the colour) a
 *  new curve takes from the graph's first styled curve, so a scatter plot stays one. */
const TRACE_KEYS = ["width", "line", "dash", "marker", "markerSize", "markerShape", "markerEdgeWidth", "markerInterior"] as const;
function inheritTrace(drawn: readonly number[], added: readonly number[]): void {
  const { seriesStyles } = useApp.getState();
  const from = drawn.map((k) => seriesStyles[k]).find(Boolean);
  if (!from) return;
  const look = Object.fromEntries(TRACE_KEYS.filter((k) => from[k] !== undefined).map((k) => [k, from[k]]));
  if (Object.keys(look).length === 0) return;
  const next = { ...seriesStyles };
  for (const c of added) if (!next[c]) next[c] = { ...look };
  useApp.setState({ seriesStyles: next });
}

const named = (src: Dataset, cols: readonly number[]): string =>
  cols.length <= 2 ? cols.map((c) => src.data.labels[c] ?? `col ${c + 1}`).join(", ") : `${cols.length} columns`;

/** The toast after a drop: the WINDOW named (its title, "multi.csv (2)" -- the dataset's name is no help when two
 *  graphs plot it) and what the columns became there (a band picks the axis). */
function done(what: string, zone: AxisZone | null, windowId?: string): void {
  const s = useApp.getState();
  const win = s.plotWindows.find((w) => w.id === (windowId ?? s.focusedWindowId));
  const where = win ? displayedWindowTitle(win, s.datasets) : "the graph";
  const axis = zone === "y2" ? " (right Y)" : zone === "y" ? " (left Y)" : "";
  toast(zone === "x" ? `Set ${what} as X of ${where}` : `Added ${what} to ${where}${axis}`, "ok", { action: { label: "Undo", onClick: () => useApp.getState().undo() } });
}

const refuse = (msg: string): false => (toast(msg, "danger"), false);

/** Drop the payload's columns on the graph `targetId` shows. `zone` null = the
 *  middle of the plot or the menu: add as Y. `windowId`: the window dropped on. */
export async function addDroppedColumns(targetId: string, payload: ColumnDragPayload | string, zone: AxisZone | null, windowId?: string): Promise<boolean> {
  const p = typeof payload === "string" ? decodeColumns(payload) : payload;
  const s = useApp.getState();
  const src = s.datasets.find((d) => d.id === p?.datasetId);
  const target = s.datasets.find((d) => d.id === targetId);
  if (!p || !src || !target) return refuse("that sheet or graph is gone");
  if (is2DMap(src.data)) return refuse("a map sheet has no curves to add");
  let cols = [...new Set(p.cols)].filter((c) => c >= 0 && c < src.data.labels.length && !src.channelRoles?.[c]);
  if (cols.length === 0) return refuse("nothing to add: the X column and Label/Ignore columns are not curves");
  const skipped = p.cols.length - cols.length;
  const note = skipped > 0 ? ` (${skipped} not plottable skipped)` : "";
  const same = src.id === targetId && !target.linkedCurves;

  if (zone === "x") {
    if (!same) {
      return refuse(target.linkedCurves
        ? `can't set “${named(src, cols)}” as X: “${target.name}” draws several sheets, each curve against its own X — add it as a curve instead`
        : `can't set “${named(src, cols)}” as X: it belongs to “${src.name}”, not to “${target.name}”, the sheet this graph plots`);
    }
    if (cols.length > 1) return refuse("drop one column on the X axis");
  }

  // An error column of a sibling Y plotted here is that curve's error bars, not a curve (one undo step); else a curve, with the reason.
  let notes: string[] = [];
  if (zone !== "x") {
    if (same && s.activeId !== targetId) return refuse(`“${target.name}” is not the focused graph — click it, then drag again`);
    const e = bindDroppedErrors(targetId, src, cols, same);
    notes = e.notes;
    if (e.bound.length > 0 && e.rest.length === 0) return true;
    cols = e.rest;
  }

  if (same) {
    if (s.activeId !== targetId) return refuse(`“${target.name}” is not the focused graph — click it, then drag again`);
    let axis: AxisAssignment = { xKey: s.xKey, yKeys: s.yKeys, y2Keys: s.y2Keys };
    const reasons: string[] = [];
    let categorical: string | undefined;
    for (const channel of cols) {
      const r = resolveAxisDrop(src, axis, zone ?? "y", { datasetId: src.id, channel });
      if (r.noop) reasons.push(r.noop);
      categorical ??= r.categoricalXNote;
      for (const a of r.actions) axis = a.kind === "setXKey" ? { ...axis, xKey: a.xKey } : a.kind === "setYKeys" ? { ...axis, yKeys: a.yKeys } : { ...axis, y2Keys: a.y2Keys };
    }
    const changed = axis.xKey !== s.xKey || axis.yKeys !== s.yKeys || axis.y2Keys !== s.y2Keys;
    if (!changed) return refuse(`nothing added — ${reasons[0] ?? "already on the graph"}`);
    oneUndoStep("add columns to graph", () => {
      const now = useApp.getState();
      if (axis.xKey !== s.xKey) now.setXKey(axis.xKey);
      if (axis.yKeys !== s.yKeys) now.setYKeys(axis.yKeys);
      if (axis.y2Keys !== s.y2Keys) now.setY2Keys(axis.y2Keys);
      inheritTrace(s.yKeys ?? defaultDenseChannels(src.data, s.xKey), cols);
    });
    if (categorical) toast(categorical, "info");
    done(named(src, cols) + note, zone, windowId);
    noteErrorCurves(notes);
    return true;
  }

  // A live graph, or another sheet: linked curves, each against its own sheet's X.
  const own = curveX(src, null);
  const have = layerCurvesOf(s, targetId);
  const curves: LinkedCurve[] = cols
    .map((c) => ({ datasetId: src.id, xKey: own[c] ?? null, yKey: c, label: `${src.name}: ${src.data.labels[c] ?? ""}`, labelFrom: "nameCol" as const }))
    .filter((c) => !have.some((h) => h.datasetId === c.datasetId && h.yKey === c.yKey && h.xKey === c.xKey));
  if (curves.length === 0) return refuse(`“${named(src, cols)}” is already on “${target.name}”`);
  if (!(await confirmLargeOverlay(have, [...have, ...curves], useApp.getState().datasets))) return false;
  if (!target.linkedCurves && useApp.getState().activeId !== targetId) return refuse(`“${target.name}” is not the focused graph — click it, then drag again`);
  const y2 = zone === "y2";
  const ok = oneUndoStep("add columns to graph", () => {
    if (!appendCurvesTo(targetId, curves, true)) return false;
    const now = useApp.getState();
    // The graph's own curves are its columns, in order: the new ones sit right after the old.
    const drawn = have.map((_, i) => i);
    inheritTrace(drawn, curves.map((_, i) => have.length + i));
    if (y2) {
      const right = [...(now.y2Keys ?? []), ...curves.map((_, i) => have.length + i)];
      // The left title was the auto one over every curve, these included: it names the left curves only.
      const all = now.datasets.find((d) => d.id === now.activeId)?.linkedCurves ?? [];
      const left = now.yAxisLabel === linkedGraphYTitle(all, now.datasets, now.y2Keys) ? linkedGraphYTitle(all, now.datasets, right) : null;
      now.setY2Keys(right);
      if (left !== null) useApp.setState({ yAxisLabel: left });
    }
    // A plain graph became a live one: the window dropped on shows it, even a pinned one.
    const landed = now.activeId;
    if (windowId && !target.linkedCurves && landed && landed !== targetId && now.plotWindows.some((w) => w.id === windowId)) now.rebindWindow(windowId, landed);
    return true;
  });
  if (!ok) return false;
  done(named(src, cols) + note, zone, windowId);
  noteErrorCurves(notes);
  return true;
}

/** Most curves one dropped batch adds (a many-sheet workbook); the rest stay in the Library. */
export const MAX_DROPPED_CURVES = 12;

/** The windows, focus, selection and view as `before` had them. An import
 *  focuses (and re-points the focused window at) the new data, which is right
 *  for "open this file" but wrong for a file dropped ON a graph: the files are
 *  for that graph, so it keeps its window, its focus and its view. */
function restoreFocus(before: AppState): void {
  const reset = Object.keys(analysisResultReset()) as (keyof AppState)[];
  useApp.setState({
    ...snapshotView(before),
    ...Object.fromEntries(reset.map((k) => [k, before[k]])),
    plotWindows: before.plotWindows,
    focusedWindowId: before.focusedWindowId,
    activeId: before.activeId,
    worksheetId: before.worksheetId,
    selectedIds: before.selectedIds,
    librarySelection: before.librarySelection,
    stageTab: before.stageTab,
  });
}

/** Add the datasets `imported` (the import's resulting ids) to the graph window
 *  `windowId` shows. `before`: the state when the files were dropped; the import
 *  and the add then undo as one step. */
export async function addImportedToGraph(targetId: string, windowId: string, imported: Promise<readonly string[]>, before?: AppState): Promise<boolean> {
  const ids = await imported;
  const s = useApp.getState();
  if (ids.length === 0 || !s.plotWindows.some((w) => w.id === windowId)) return false; // nothing came in, or the window closed meanwhile
  if (before?.plotWindows.some((w) => w.id === windowId)) restoreFocus(before); // the import focused the new data: the graph to add to is the dropped-on window's
  else s.focusWindow(windowId);
  const target = s.datasets.find((d) => d.id === targetId);
  const added = await addDatasetsToGraph(targetId, ids, MAX_DROPPED_CURVES);
  if (added) {
    // A plain graph became a live one: the window dropped on shows it, and the windows
    // the landing opened for the new graph are not wanted -- the files joined this one.
    const now = useApp.getState();
    const landed = now.activeId;
    if (target && !target.linkedCurves && landed && landed !== targetId) {
      const fresh = new Set([...ids, landed]);
      for (const w of now.plotWindows) if (w.id !== windowId && w.datasetId && fresh.has(w.datasetId)) now.closeWindow(w.id);
      now.rebindWindow(windowId, landed);
    }
  }
  if (before) foldSince(before.history.at(-1)?.seq ?? -1, "add dropped files to graph");
  return added;
}

/** What a drop onto a graph carried (components/Stage/graphDrop.ts). */
export interface Dropped {
  book: string;
  dataset: string;
  columns: string;
  imported?: Promise<readonly string[]>;
  before?: AppState;
  zone: AxisZone | null;
  windowId?: string;
}

/** Route a drop onto the graph `targetId` shows. */
export async function dropOnto(targetId: string, d: Dropped): Promise<boolean> {
  if (d.columns) return addDroppedColumns(targetId, d.columns, d.zone, d.windowId);
  if (d.imported && d.windowId) return addImportedToGraph(targetId, d.windowId, d.imported, d.before);
  return addDroppedToGraph(targetId, d);
}

/** The column menu's "Add to graph": focus the graph window picked, then add. */
export function addColumnsToWindow(windowId: string, datasetId: string, cols: readonly number[]): Promise<boolean> {
  const s = useApp.getState();
  const target = s.plotWindows.find((w) => w.id === windowId)?.datasetId;
  if (!target) return Promise.resolve(false);
  s.focusWindow(windowId); // the graph to add to is the one picked
  return addDroppedColumns(target, { datasetId, cols: [...cols] }, null, windowId);
}
