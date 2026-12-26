// What a file dropped ON a graph takes back and folds once its import has
// landed (store/columnGraphDrop.ts, audit 2026-12-26 D2): ONLY what the import
// itself did, never the whole store as it was at the drop.
//
// An import focuses the new data: it re-points the focused window, opens
// windows, moves the selection and the view. For a drop on a graph that is
// unwanted (the files are for that graph), so it is taken back. The import can
// take a long time, though, and whatever the user did meanwhile -- titled
// another graph, opened a window, changed the selection -- is theirs.
//
// HOW the import's own changes are told from the user's: the import records
// its own undo entry at each landing (store/importDatasets.ts, one per file
// run, split by an edit made between two files). That entry's snapshot IS the
// store just before the landing, and the next entry's snapshot (or the live
// store) is what came after it. So for each landing, last first, a value is
// put back to what it was before the landing only where it is still what the
// landing left; a value changed since is the user's and stays.
//
// History: the landings and the add are folded into one step only as far back
// as they are contiguous. An edit the user made in between keeps its own
// entry, and the steps before it stay separate ones.
//
// Known limit: a change that records no undo entry (moving a window, a
// selection) made AFTER a landing and before the next entry is told from the
// landing only by its value, so a window the import re-pointed and the user
// then only moved goes back to its pre-import record. The time for that is the
// moment between the file landing and the drop being applied, not the upload.

import type { PlotView, PlotWindow } from "../lib/plotview";
import { snapshotView } from "../lib/plotview";
import type { HistorySnapshot } from "./historySnapshot";
import { useApp, type AppState } from "./useApp";
import { analysisResultReset } from "./windowFocus";

/** One landing of the import: the store just before it, and just after (null: the live store). */
export interface Landing {
  seq: number;
  before: HistorySnapshot;
  after: HistorySnapshot | null;
}

/** The import's own undo entries recorded after `sinceSeq`: those whose step brought one of `ids` in. */
export function landingsSince(s: AppState, sinceSeq: number, ids: readonly string[]): Landing[] {
  const mine = new Set(ids);
  const count = (list: readonly { id: string }[]): number => list.reduce((n, d) => n + (mine.has(d.id) ? 1 : 0), 0);
  const out: Landing[] = [];
  s.history.forEach((e, i) => {
    if (e.seq <= sinceSeq) return;
    const after = s.history[i + 1]?.snapshot ?? null;
    if (count(e.snapshot.datasets) < count((after ?? s).datasets)) out.push({ seq: e.seq, before: e.snapshot, after });
  });
  return out;
}

/** Did the user record an edit of their own after `sinceSeq`? */
export const editedSince = (s: AppState, sinceSeq: number, landings: readonly Landing[]): boolean =>
  s.history.some((e) => e.seq > sinceSeq && !landings.some((l) => l.seq === e.seq));

interface Focus {
  plotWindows: readonly PlotWindow[];
  focusedWindowId: AppState["focusedWindowId"];
  activeId: AppState["activeId"];
  worksheetId: AppState["worksheetId"];
  selectedIds: AppState["selectedIds"];
  view: PlotView;
}

const focusOf = (s: Pick<AppState, "plotWindows" | "focusedWindowId" | "activeId" | "worksheetId" | "selectedIds">, view: PlotView): Focus => ({
  plotWindows: s.plotWindows, focusedWindowId: s.focusedWindowId, activeId: s.activeId, worksheetId: s.worksheetId, selectedIds: s.selectedIds, view,
});

/** The same window record. A snapshot's focused window is a copy holding its drawn fit (`document`). */
function sameWindow(a: PlotWindow | undefined, b: PlotWindow | undefined): boolean {
  if (a === b) return true;
  if (!a || !b) return false;
  const keys = new Set([...Object.keys(a), ...Object.keys(b)]) as Set<keyof PlotWindow>;
  keys.delete("document" as keyof PlotWindow);
  return [...keys].every((k) => a[k] === b[k]);
}

const sameView = (a: PlotView, b: PlotView): boolean => (Object.keys(a) as (keyof PlotView)[]).every((k) => a[k] === b[k]);

/** `cur` with one landing taken back: `b` before it, `a` after it. */
function without(cur: Focus, b: Focus, a: Focus): Focus {
  const curBy = new Map(cur.plotWindows.map((w) => [w.id, w]));
  const aBy = new Map(a.plotWindows.map((w) => [w.id, w]));
  const wasThere = new Set(b.plotWindows.map((w) => w.id));
  const windows: PlotWindow[] = [];
  for (const bw of b.plotWindows) {
    const cw = curBy.get(bw.id);
    if (!cw) continue; // closed since
    windows.push(sameWindow(cw, aBy.get(bw.id)) ? bw : cw); // as the landing left it: back as it was; else the user's
  }
  // A window the landing opened goes, unless it was changed since; one opened since stays.
  for (const cw of cur.plotWindows) if (!wasThere.has(cw.id) && !sameWindow(cw, aBy.get(cw.id))) windows.push(cw);
  const pick = <K extends "focusedWindowId" | "activeId" | "worksheetId" | "selectedIds">(k: K): Focus[K] => (cur[k] === a[k] ? b[k] : cur[k]);
  return {
    plotWindows: windows,
    focusedWindowId: pick("focusedWindowId"),
    activeId: pick("activeId"),
    worksheetId: pick("worksheetId"),
    selectedIds: pick("selectedIds"),
    view: sameView(cur.view, a.view) ? b.view : cur.view,
  };
}

/** Take back what the import's landings did to the windows, the focus, the selection and the view.
 *  `before`: the store when the files were dropped. Nothing happened meanwhile: exactly that focus again, and true. */
export function takeBackImportFocus(before: AppState, landings: readonly Landing[], edited: boolean): boolean {
  const live = useApp.getState();
  const liveFocus = focusOf(live, snapshotView(live));
  let cur = liveFocus;
  for (const l of [...landings].reverse()) cur = without(cur, focusOf(l.before, l.before.view), l.after ? focusOf(l.after, l.after.view) : liveFocus);
  // The snapshot's window copies are the drop-time records wherever nothing changed.
  const atDrop = new Map(before.plotWindows.map((w) => [w.id, w]));
  const resolved = cur.plotWindows.map((w) => (sameWindow(w, atDrop.get(w.id)) ? atDrop.get(w.id)! : w));
  const asDropped = resolved.length === before.plotWindows.length && resolved.every((w, i) => w === before.plotWindows[i]);
  const quiet = !edited && asDropped && cur.focusedWindowId === before.focusedWindowId && cur.activeId === before.activeId
    && cur.worksheetId === before.worksheetId && cur.selectedIds === before.selectedIds;
  if (quiet) {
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
    return true;
  }
  const datasets = new Set(live.datasets.map((d) => d.id));
  const selectedIds = cur.selectedIds.every((id) => datasets.has(id)) ? cur.selectedIds : cur.selectedIds.filter((id) => datasets.has(id));
  useApp.setState({
    ...cur.view,
    plotWindows: asDropped ? before.plotWindows : resolved,
    focusedWindowId: cur.focusedWindowId,
    activeId: cur.activeId,
    worksheetId: cur.worksheetId,
    selectedIds,
    // A dataset selection put back displaces a tree selection the import made (L0.25, as an undo does).
    ...(selectedIds !== live.selectedIds && selectedIds.length > 0 ? { librarySelection: null } : {}),
  });
  return false;
}

/** Fold the drop's own steps into one named `label`: the landings and every entry recorded after `addedAfter`
 *  (the add), as far back from the top as they are contiguous. An entry of the user's ends the fold. */
export function foldDropSteps(landings: readonly Landing[], addedAfter: number, label: string): void {
  useApp.setState((s) => {
    const own = (seq: number): boolean => seq > addedAfter || landings.some((l) => l.seq === seq);
    let i = s.history.length;
    while (i > 0 && own(s.history[i - 1]!.seq)) i -= 1;
    return i === s.history.length ? {} : { history: [...s.history.slice(0, i), { ...s.history[i]!, label }] };
  });
}
