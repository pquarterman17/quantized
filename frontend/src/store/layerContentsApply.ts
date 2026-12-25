// Apply a Layer Contents draft (lib/layerContents.ts, origin gap audit 3 N1)
// to the graph the focused window shows, as ONE undo step.
//
// A LIVE graph (`linkedCurves`): its removals, moves and inserts run as column
// shifts through the shared column-shift guard (store/columnRemovalRefs.ts),
// so a curve's style, label, hidden state, Y2 placement and error key follow
// the curve -- in the live view, every window bound to the graph, saved
// figures and any graph drawing from this one -- then the curves take their
// draft bindings and the graph is re-assembled from its live sources.
//
// A PLAIN dataset's graph: removing or reordering its own curves edits the
// view (which channels are drawn, and in what order); adding or re-binding a
// curve makes it a live graph of the draft's curves (the window is rebound to
// it; the kept curves keep their styles), exactly as "Add curve" always did.
//
// Loaded on demand (the dialog chunk and the drop-onto-graph gesture).

import { NOTHING_TO_ADD } from "../lib/addToGraph";
import { idList } from "../lib/dndIds";
import { remapDatasetChannels, type ColumnShift } from "../lib/channelRemap";
import { remapMetaErrorRoles } from "../lib/worksheetColumnOps";
import { layerRowsChanged, layerRowsProblems, layerShifts, sameBinding, type LayerRow } from "../lib/layerContents";
import { assembleLinkedCurves, curvesForDatasets, linkedGraphReaches, linkedGraphYTitle } from "../lib/linkedCurves";
import { curveCountAfter, withErrorShifts } from "../lib/linkedCurvesErrors";
import { is2DMap } from "../lib/mapdata";
import { confirmLargeOverlay } from "../lib/overlayRowWarning";
import { primaryChannel } from "../lib/plotdataExtras";
import { UNRESOLVED_SOURCE } from "../lib/linkedCurvesLite";
import { drawnCurves, landGraph } from "../lib/plotSelectedTogetherRun";
import type { Dataset, DataStruct, LinkedCurve } from "../lib/types";
import { columnRemovalRefsPatch } from "./columnRemovalRefs";
import { flushLinkedCurves, noteAssembled, watchLinkedCurves } from "./linkedCurvesSync";
import { resolvePendingEdit } from "./pendingEdit";
import { toast } from "./toasts";
import { useApp, type AppState } from "./useApp";

const PLACEHOLDER: LinkedCurve = { datasetId: UNRESOLVED_SOURCE, xKey: null, yKey: -1, label: "" };

/** The curve list after one column shift (an inserted column is a placeholder
 *  until the draft's bindings land). */
function shiftCurves(curves: readonly LinkedCurve[], shift: ColumnShift): LinkedCurve[] {
  const out = [...curves];
  if (typeof shift === "number") out.splice(shift, 1);
  else if ("inserted" in shift) out.splice(shift.inserted, 0, PLACEHOLDER);
  else out.splice(shift.to, 0, ...out.splice(shift.from, 1));
  return out;
}

/** The focused graph's curves now (the dialog's starting draft). */
export function activeLayerCurves(): LinkedCurve[] {
  const s = useApp.getState();
  return s.activeId ? layerCurvesOf(s, s.activeId) : [];
}

/** The draft's curves for the graph `targetId` shows: what the dialog lists. */
export function layerCurvesOf(s: AppState, targetId: string): LinkedCurve[] {
  const ds = s.datasets.find((d) => d.id === targetId);
  if (!ds) return [];
  return ds.linkedCurves ?? (s.activeId === targetId ? drawnCurves(ds) : []);
}

/** Apply `rows` to the graph `targetId` shows. Returns true when it changed
 *  something; a draft with problems is refused (toast) and changes nothing. */
export function applyLayerContents(targetId: string, rows: readonly LayerRow[], drafted?: readonly LinkedCurve[], quiet = false): boolean {
  flushLinkedCurves(); // a mask just set on the graph reaches its sources first
  const s = useApp.getState();
  const target = s.datasets.find((d) => d.id === targetId);
  if (!target) return false;
  const old = layerCurvesOf(s, targetId);
  // The draft's `from` indices name the curves as the dialog saw them: if the
  // graph changed since (an Undo, a drop), they could land on other curves.
  if (drafted && JSON.stringify(drafted) !== JSON.stringify(old)) {
    toast(`“${target.name}” changed while Layer Contents was open — reopen it to edit the current curves`, "danger");
    return false;
  }
  if (!layerRowsChanged(old, rows)) return false;
  const problems = layerRowsProblems(old, rows, s.datasets, (id) => !!target.linkedCurves && linkedGraphReaches(s.datasets, id, targetId));
  if (problems.length > 0) {
    toast(`can't change “${target.name}”: ${problems[0]}`, "danger");
    return false;
  }
  if (target.linkedCurves) applyToGraph(target, old, rows, quiet);
  else applyToPlain(target, old, rows, quiet);
  return true;
}

function applyToGraph(target: Dataset, old: readonly LinkedCurve[], rows: readonly LayerRow[], quiet = false): void {
  const id = target.id;
  // A live graph is assembled, never a pending book; the guard keeps the rule uniform.
  if (resolvePendingEdit(useApp.getState, target, "editing layer contents", () => applyToGraph(target, old, rows, quiet))) return;
  const s0 = useApp.getState();
  s0.recordHistory("edit layer contents");
  const autoTitle = s0.activeId === id && s0.yAxisLabel === linkedGraphYTitle(old, s0.datasets, s0.y2Keys);
  let cur: AppState = s0;
  let out: Partial<AppState> = {};
  // A graph carrying its curves' error bars has an error column per curve after the curves (lib/linkedCurvesErrors.ts):
  // a curve shift is then two column shifts, the curve's and its error's, so every reference follows both.
  let n = old.length;
  const block = target.data.labels.length === 2 * n && n > 0;
  for (const curveShift of layerShifts(old.length, rows)) {
    for (const [k, shift] of (block ? withErrorShifts(curveShift, n) : [curveShift]).entries()) {
      const ds = cur.datasets.find((d) => d.id === id);
      if (!ds?.linkedCurves) break;
      // Only the curve's own shift edits the curve list; its error shift moves columns alone.
      const linkedCurves = k === 0 ? shiftCurves(ds.linkedCurves, shift) : ds.linkedCurves;
      // No reassembly per shift (one Apply stays O(rows x curves)): the data is
      // rebuilt once below; only its column-indexed error pairings move now.
      const next: Dataset = { ...ds, ...remapDatasetChannels(ds, shift), linkedCurves, data: shiftMeta(ds.data, shift) };
      const datasets = cur.datasets.map((d) => (d.id === id ? next : d));
      const patch = { datasets, ...columnRemovalRefsPatch(cur, id, shift, datasets) };
      out = { ...out, ...patch };
      cur = { ...cur, ...patch };
    }
    n = curveCountAfter(n, curveShift);
  }
  // The draft's bindings (re-bound and added curves), assembled from the live sources.
  const curves = rows.map((r) => r.curve);
  // A curve re-bound to other data loses what described the OLD data: its
  // typed legend label and any error-bar pairing on its column.
  const rebound = new Set(rows.flatMap((r, i) => (r.from !== null && !sameBinding(r.curve, old[r.from]) ? [i] : [])));
  const ds = withoutPairings(cur.datasets.find((d) => d.id === id)!, rebound);
  // The mask lives on the source points (lib/linkedCurves.linkedGraphMask), so it follows every curve.
  const graph = noteAssembled({ ...ds, linkedCurves: curves, data: assembleLinkedCurves(curves, cur.datasets, ds.data) }, cur.datasets);
  const datasets = cur.datasets.map((d) => (d.id === id ? graph : d));
  // An added curve is drawn: a view that names its curves gains it.
  const added = rows.flatMap((r, i) => (r.from === null ? [i] : []));
  const withAdded = (keys: number[] | null): number[] | null => (keys === null ? null : [...keys, ...added]);
  const plotWindows = (out.plotWindows ?? cur.plotWindows).map((w) =>
    w.datasetId === id ? { ...w, view: { ...w.view, yKeys: withAdded(w.view.yKeys), ...forgetColumns(w.view, rebound) } } : w,
  );
  useApp.setState({
    ...out,
    datasets,
    plotWindows,
    ...(cur.activeId === id ? { yKeys: withAdded(cur.yKeys), ...forgetColumns(cur, rebound) } : {}),
    ...(autoTitle ? { yAxisLabel: linkedGraphYTitle(curves, datasets, cur.y2Keys) } : {}),
  });
  watchLinkedCurves();
  if (!quiet) toast(`updated “${target.name}”: ${curves.length} curve${curves.length === 1 ? "" : "s"} — Undo restores the previous layer`, "ok");
}

/** `data` with its column-indexed error pairings moved by one shift. */
function shiftMeta(data: DataStruct, shift: ColumnShift): DataStruct {
  const roles = data.metadata?.error_roles;
  return Array.isArray(roles) ? { ...data, metadata: { ...data.metadata, error_roles: remapMetaErrorRoles(roles, shift) } } : data;
}

const touches = (cols: Set<number>) => (b: { channel?: unknown; target?: unknown }) =>
  cols.has(b.channel as number) || cols.has(b.target as number);

/** The graph without any error pairing (declared or confirmed) on `cols`. */
function withoutPairings(ds: Dataset, cols: Set<number>): Dataset {
  if (cols.size === 0) return ds;
  const roles = ds.data.metadata?.error_roles;
  const meta = Array.isArray(roles)
    ? { ...ds.data, metadata: { ...ds.data.metadata, error_roles: roles.filter((r) => !touches(cols)(r as object)) } }
    : ds.data;
  const errorRoles = ds.errorRoles?.filter((b) => !touches(cols)(b));
  return { ...ds, data: meta, ...(ds.errorRoles ? { errorRoles: errorRoles?.length ? errorRoles : undefined } : {}) };
}

/** A view's typed labels and error keys, minus those of `cols`. */
function forgetColumns(v: Pick<AppState, "seriesLabels" | "errKeys">, cols: Set<number>): Pick<AppState, "seriesLabels" | "errKeys"> | object {
  if (cols.size === 0) return {};
  const seriesLabels = Object.fromEntries(Object.entries(v.seriesLabels).filter(([k]) => !cols.has(Number(k))));
  const errKeys = Object.fromEntries(Object.entries(v.errKeys).filter(([k, e]) => !cols.has(Number(k)) && !cols.has(e)));
  return { seriesLabels, errKeys };
}

function applyToPlain(target: Dataset, old: readonly LinkedCurve[], rows: readonly LayerRow[], quiet = false): void {
  const s = useApp.getState();
  const ownOnly = rows.every((r) => r.from !== null && sameBinding(r.curve, old[r.from]));
  if (ownOnly) {
    // Remove / reorder the dataset's own curves: which channels are drawn, in order.
    s.recordHistory("edit layer contents");
    const keys = rows.map((r) => r.curve.yKey);
    const hidden = s.hiddenChannels.filter((c) => !keys.includes(c));
    useApp.setState({ yKeys: [...keys, ...hidden], seriesOrder: [...keys, ...hidden] });
    if (!quiet) toast(`updated “${target.name}”: ${keys.length} curve${keys.length === 1 ? "" : "s"}`, "ok");
    return;
  }
  const graph = landGraph(rows.map((r) => r.curve), true, rows.map((r) => (r.from !== null && sameBinding(r.curve, old[r.from]) ? old[r.from].yKey : null)));
  // The kept curves keep their styles: re-keyed onto the graph's columns.
  const styles = Object.fromEntries(
    rows.flatMap((r, i) => {
      const style = r.from === null ? undefined : s.seriesStyles[old[r.from].yKey];
      return style ? [[i, style]] : [];
    }),
  );
  if (Object.keys(styles).length > 0) useApp.setState({ seriesStyles: styles });
  if (!quiet) toast(`made a live graph “${graph.name}” with ${rows.length} curves`, "ok");
}

/** Drag a dataset (or a book: every sheet in it) from the Library onto a
 *  graph: its Y columns — the designated Y columns, each on its own X, else
 *  its primary channel — join the graph as linked curves (one undo step). */
export async function addDatasetsToGraph(targetId: string, ids: readonly string[], maxCurves = Infinity): Promise<boolean> {
  let sources: Dataset[];
  try {
    sources = await useApp.getState().resolveDatasets([...ids]);
  } catch (e) {
    toast(`couldn't load the dropped data — ${e instanceof Error ? e.message : "error"}`, "danger");
    return false;
  }
  const target = useApp.getState().datasets.find((d) => d.id === targetId);
  const usable = sources.filter((d) => !is2DMap(d.data) && d.id !== targetId);
  const all = curvesForDatasets(usable, (d) => primaryChannel(d.data));
  const curves = all.slice(0, maxCurves); // a many-sheet file: the first sheets' curves, said in a toast
  if (curves.length < all.length) toast(`added the first ${curves.length} of ${all.length} curves — add the rest from Layer Contents`, "info");
  if (!target || curves.length === 0) {
    const why = sources.length === 0 ? NOTHING_TO_ADD : sources.every((d) => d.id === targetId) ? "That data is already on the graph." : "A 2-D map has no curves to add to a graph.";
    toast(target ? why : "that graph is gone", target ? "info" : "danger");
    return false;
  }
  // Past ~300k overlaid rows autosave may stop fitting: say so before building it.
  const before = target?.linkedCurves ? layerCurvesOf(useApp.getState(), targetId) : [];
  if (target && !(await confirmLargeOverlay(before, [...layerCurvesOf(useApp.getState(), targetId), ...curves], useApp.getState().datasets))) {
    toast("nothing added: the overlay was too large and you cancelled", "info");
    return false;
  }
  // A plain dataset's graph is the focused window's drawn curves: if focus
  // moved to another window while the drop loaded, they are not the ones the
  // data was dropped on -- never build a graph from the wrong window.
  if (!target.linkedCurves && useApp.getState().activeId !== targetId) {
    toast(`the drop on “${target.name}” was not applied: another graph took focus while it loaded — drop it again`, "danger");
    return false;
  }
  return appendCurvesTo(targetId, curves);
}

/** A Library drop (a book, else one dataset) onto the graph `targetId` shows. */
export function addDroppedToGraph(targetId: string, dropped: { book: string; dataset: string }): Promise<boolean> {
  // A multi-selection drag carries its ids as a JSON array in the book slot.
  const ids = idList(dropped.book) ?? (dropped.book
    ? useApp.getState().datasets.filter((d) => d.workbookId === dropped.book).map((d) => d.id)
    : [dropped.dataset]);
  return addDatasetsToGraph(targetId, ids);
}

/** Append `curves` to the graph `targetId` shows (one undo step). */
export function appendCurvesTo(targetId: string, curves: readonly LinkedCurve[], quiet = false): boolean {
  const s = useApp.getState();
  const old = layerCurvesOf(s, targetId);
  return applyLayerContents(targetId, [...old.map((curve, from) => ({ curve, from })), ...curves.map((curve) => ({ curve, from: null }))], undefined, quiet);
}
