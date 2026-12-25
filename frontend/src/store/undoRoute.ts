// What Ctrl+Z and Ctrl+Shift+Z step through (GUI_REDESIGN_PLAN 5.4, owner decision 6): one order over two histories, the
// edits (./history) and the zooms and pans (./viewHistory), which stay separate stacks. Lazy, behind ./undoRouteLazy.
//
// THE MODEL
//  * A step is an entry of the edit stack, or one finished view gesture: a box zoom, a pan drag, a wheel or key burst, a
//    scroller drag, a reset. A drag on an axis strip is in both stacks and is one step (./historyPair).
//  * A view step belongs to the graph it was made on: document, window and dataset. Only the graph in front has its view
//    steps undone. A step whose window or dataset is gone waits: it is not offered and blocks nothing, and it counts again
//    when an undo brings its graph back.
//  * One counter numbers both stacks and every move renumbers what it moves, so the newest number is what happened last,
//    in each direction. Undo takes the newest of the top edit and the front graph's newest view step.
//  * AN IMPORT, A DELETE OR A DATA EDIT IS NEVER UNDONE WHILE A NEWER VIEW STEP EXISTS, in any graph. When that step is
//    another graph's, only a restyling of the graph in front is undone past it; otherwise nothing happens and a notice
//    names the step and offers the edit explicitly (`refuse`).
//  * A new edit clears Redo: also of a view step undone before it (`editFloor`), which only Next view still reaches. A new
//    view step does not clear an undone edit: undo, zoom to look, redo works.
//  * Previous view is an undo of the front graph's newest view step even under newer edits; Redo or Next view returns it.
//  * A zoom that showing other data in the window has dropped (that records nothing and leaves the axes on auto) is not
//    undone, as there is nothing left to take back; it still holds an older data edit back, with a notice.
//  * A burst still waiting for its idle time is settled first; while a pan is held the key does nothing.
//  * A zoom inside a stacked, facet or break plot is on the drawn panels only (../lib/panelZoom) and lasts until they are
//    drawn again. While it does, it takes its place in the order like any view step of the graph in front.
//  * Both stacks are capped by "Undo steps" and last for the session; an evicted step no longer exists.

import { flushSync } from "react-dom";

import { listenEachDocument } from "../lib/focusedDoc";
import { namedHistoryLabel } from "../lib/historyLabel";
import { panelZooms, prunePanelZooms, showPanels, type PanelZoom } from "../lib/panelZoom";
import { pendingViews, settleViews } from "../lib/pendingView";
import { displayedWindowTitle, snapshotView, type PlotView } from "../lib/plotview";
import type { HistoryEntry } from "./history";
import { editFloor, endRun, lastSeq, ownsNav, stampOf, stampStep, viewPairing } from "./historyNav";
import { pairedStep } from "./historyPair"; // and with it the pairing and the right-axis ranges, from the first undo on
import { snapshotOf, type HistorySnapshot } from "./historySnapshot";
import { toast, useToasts } from "./toasts";
import { undoRoute } from "./undoRouteLazy";
import { useApp, type AppState } from "./useApp";
import { isDropped, noteRedone, noteUndone, same, showStored, stateAfter, stateBefore } from "./viewExact";
import { movedStep, ownStep, type ViewHistoryEntry } from "./viewHistory";
import { plotWindowDatasetId } from "./windowDocuments";

type Next = { edit: HistoryEntry } | { step: ViewHistoryEntry } | { panels: PanelZoom } | null;

/** What Undo (or Redo) takes next, before asking whether it may. */
function next(s: AppState, redo?: boolean): Next {
  const edit = (redo ? s.future : s.history).at(-1);
  const step = ownStep(s, redo);
  prunePanelZooms();
  const panels = (redo ? panelZooms.undone : panelZooms.done).at(-1);
  if (panels && stampOf(panels) > Math.max(edit?.seq ?? 0, step ? stampOf(step) : 0, redo ? editFloor() : 0)) return { panels };
  if (step && (redo || !isDropped(s, step)) && stampOf(step) > Math.max(edit?.seq ?? 0, redo ? editFloor() : 0)) return { step };
  return edit ? { edit } : null;
}

/** "zoom", "pan" or "reset view": what the step did to the ranges it moved. */
export function stepName(step: ViewHistoryEntry): string {
  const [a, b] = [stateBefore(step), step.after];
  if (b.xLim === null && b.yLim === null) return "reset view";
  const panned = (["xLim", "yLim"] as const).every((k) => {
    // An auto axis is measured as it was drawn.
    const [from, to] = [step.before[k] ?? a[k], b[k]];
    if (same(from, to)) return true;
    if (from?.[0] == null || from[1] == null || to?.[0] == null || to[1] == null) return false;
    const close = (p: number, q: number) => Math.abs(p - q) <= 1e-6 * Math.max(Math.abs(p), Math.abs(q));
    return close(from[1] - from[0], to[1] - to[0]) || (from[0] * to[0] > 0 && close(from[1] / from[0], to[1] / to[0]));
  });
  return panned && !(same(step.before.xLim, b.xLim) && same(step.before.yLim, b.yLim)) ? "pan" : "zoom";
}

const editName = (s: AppState): string => namedHistoryLabel(s.history, s.history.length - 1, s.datasets);

/** What the notice and the menu call it. A drag on an axis strip goes by its edit's name ("pan X axis"). */
function nameOf(s: AppState, p: NonNullable<Next>, redo?: boolean): string {
  if ("edit" in p) return redo ? p.edit.label : editName(s);
  if ("panels" in p) return "zoom";
  const top = (redo ? s.future : s.history).at(-1);
  return top && pairedStep(top.snapshot) === p.step ? top.label : stepName(p.step);
}

undoRoute.label = (s, redo) => {
  const p = next(s, redo);
  return p && nameOf(s, p, redo);
};

// ── the guarantee ───────────────────────────────────────────────────────────

/** Steps the user chose to undo past, as numbered then: they hold nothing back until they are moved again. */
const passed = new WeakMap<ViewHistoryEntry, number>();

/** View steps newer than `edit` that Undo will not take first: another graph's that is still there, or a dropped zoom. */
const newerElsewhere = (s: AppState, edit: HistoryEntry): ViewHistoryEntry[] =>
  s.viewHistory.filter((e) => stampOf(e) > edit.seq && passed.get(e) !== stampOf(e) && e.doc === s.docEpoch &&
    s.plotWindows.some((w) => w.id === e.win) && (e.ds === null || s.datasets.some((d) => d.id === e.ds)));

/** What a restyling of the graph in front may change in a snapshot; any other difference is content. */
const LOOK: ReadonlySet<keyof HistorySnapshot> = new Set([
  "view", "plotWindows", "activeId", "selectedIds", "worksheetId", "expandedFolders", "macroSteps", "techniqueViewMemory", "carriedComposition",
]);

/** A view without the ranges a zoom moves. */
const lookOf = (v: PlotView): PlotView => ({
  ...v, xLim: null, yLim: null, xStep: null, yStep: null, y2Lim: null, y2Step: null, yAxes: v.yAxes.map((a) => ({ ...a, lim: null, step: null })),
});

/** Did the newest edit only restyle the graph in front? Anything unsure is not. */
function restyledFront(s: AppState, { snapshot }: HistoryEntry): boolean {
  const now = snapshotOf(s);
  const ids = (h: HistorySnapshot) => h.plotWindows.map((w) => w.id);
  return snapshot.activeId === s.activeId && same(ids(snapshot), ids(now)) &&
    (Object.keys(now) as (keyof HistorySnapshot)[]).every((k) => LOOK.has(k) || snapshot[k] === now[k]) &&
    !same(lookOf(snapshot.view), lookOf(snapshotView(s)));
}

function refuse(s: AppState, held: ViewHistoryEntry[]): void {
  const asked = lastSeq();
  const step = held.reduce((a, b) => (stampOf(b) > stampOf(a) ? b : a));
  const win = s.plotWindows.find((w) => w.id === step.win)!;
  const sheet = s.datasets.find((d) => d.id === step.ds)?.name;
  const name = editName(s);
  // Reachable: another window still showing the data of the step. In this window, the data has changed since.
  const there = step.win !== s.focusedWindowId && plotWindowDatasetId(win) === step.ds;
  toast(there
    ? `The last step is a ${stepName(step)} on "${displayedWindowTitle(win, s.datasets)}". Click that graph to undo it.`
    : `There was a ${stepName(step)}${sheet ? ` on "${sheet}"` : ""} after "${name}". Undo "${name}" anyway?`, "info", {
    replaces: "undo",
    action: {
      label: `Undo ${name}`,
      onClick: () => {
        if (settleViews() || lastSeq() !== asked) return toast("Can't undo that here: something else was done after it. Use Edit ▸ Undo.", "info");
        const now = useApp.getState();
        for (const e of held) passed.set(e, stampOf(e));
        stepEdit(now);
        say("Undid", name);
      },
    },
  });
}

// ── the notice ──────────────────────────────────────────────────────────────

/** Presses closer together than this are one run, and have one notice. */
export const BURST_MS = 700;
let run: { verb: string; id: number; at: number; steps: number; left: number } | null = null;
let kept: { id: number; timer: ReturnType<typeof setTimeout> } | null = null;
/** Keep notice `id` up until the run is over (null: let go of the last one). */
function keep(id: number | null): void {
  const { hold } = useToasts.getState();
  if (kept) clearTimeout(kept.timer);
  if (kept && kept.id !== id) hold(kept.id, false);
  if (id !== null && kept?.id !== id) hold(id, true);
  kept = id === null ? null : { id, timer: setTimeout(() => keep(null), BURST_MS) };
}

/** "Undid: zoom". A run of presses keeps its one notice, which follows along and stays up while the run lasts. */
function say(verb: "Undid" | "Redid", name: string): void {
  const at = Date.now();
  const { toasts } = useToasts.getState();
  const id = run?.id ?? -1;
  const going = run?.verb === verb && at - run.at < BURST_MS;
  const steps = going ? run!.steps + 1 : 1;
  const msg = `${verb}: ${name}${going ? ` (${steps} steps)` : ""}`;
  if (going && toasts.some((t) => t.id === id)) {
    run = { verb, id, at, steps, left: lastSeq() };
    keep(id);
    useToasts.setState({ toasts: toasts.map((t) => (t.id === id ? { ...t, msg } : t)) });
    return;
  }
  toast(msg, "info", { replaces: "undo" });
  run = { verb, id: useToasts.getState().toasts.at(-1)?.id ?? -1, at, steps, left: lastSeq() };
}

// ── the two keys ────────────────────────────────────────────────────────────

/** Settle, and let the plot take the recorded range before anything undoes it: with both in one render the store goes from
 *  auto to auto, and the plot, which the gesture moved by itself, would stay zoomed. */
const settleDrawn = (): boolean => (pendingViews.size ? flushSync(() => settleViews()) : false);

const set = (patch: Partial<AppState>): void => useApp.setState(patch);

/** Take a view step back, or bring it again, to exactly what the store held. */
function moveView(step: ViewHistoryEntry, redo?: boolean): void {
  if (viewPairing.current?.through(useApp.getState, set, redo ? "forward" : "back")) return;
  const now = useApp.getState();
  const to = redo ? stateAfter(step, now) : stateBefore(step);
  (redo ? noteRedone : noteUndone)(step, now);
  set({ ...endRun(now), ...movedStep(now, step, redo), ...showStored(now, step, to), status: `${redo ? "Redid" : "Undid"} ${stepName(step)}` });
}

/** Take a zoom inside a multi-panel plot back, or bring it again. */
function movePanels(z: PanelZoom, redo?: boolean): void {
  const [from, to] = redo ? (["undone", "done"] as const) : (["done", "undone"] as const);
  panelZooms[from] = panelZooms[from].filter((e) => e !== z);
  panelZooms[to] = [...panelZooms[to], z];
  stampStep(z);
  showPanels(redo ? z.after : z.before);
  set({ ...endRun(useApp.getState()), status: `${redo ? "Redid" : "Undid"} zoom` });
}

/** Undo or redo the top edit. One that takes the X / Y range with it (an axis drag, the Axis popup) moves the graph in
 *  front, so its own is brought there first. */
export function stepEdit(s: AppState, redo?: boolean): void {
  const { snapshot } = (redo ? s.future : s.history).at(-1)!;
  if (ownsNav(snapshot) && snapshot.docEpoch === s.docEpoch && snapshot.focusedWindowId) s.focusWindow(snapshot.focusedWindowId);
  if (redo) s.redo();
  else s.undo();
}

/** Presses that waited for this module: the count they were made at, and the count the last of them left. */
const queued = { at: -1, left: -1 };

/** `at`: the step count when the key was pressed. A press overtaken by a newer action while it waited is dropped: it was
 *  not meant for that action. */
function go(at: number, redo?: boolean): void {
  if (at !== lastSeq() && !(at === queued.at && lastSeq() === queued.left)) return;
  stepOnce(redo);
  Object.assign(queued, { at, left: lastSeq() });
}

function stepOnce(redo?: boolean): void {
  if (settleDrawn()) return; // a pan is held: it is not a step yet
  if (run?.left !== lastSeq()) run = null; // something was done since: the run of presses is over
  const s = useApp.getState();
  const p = next(s, redo);
  if (!p) return toast(redo ? "nothing to redo" : "nothing to undo");
  if ("edit" in p && !redo) {
    const held = newerElsewhere(s, p.edit);
    if (held.length && !restyledFront(s, p.edit)) return refuse(s, held);
  }
  const name = nameOf(s, p, redo);
  if ("step" in p) moveView(p.step, redo);
  else if ("panels" in p) movePanels(p.panels, redo);
  else stepEdit(s, redo);
  say(redo ? "Redid" : "Undid", "edit" in p && redo ? editName(useApp.getState()) : name);
}

export const undoLast = (at = lastSeq()): void => go(at);
export const redoLast = (at = lastSeq()): void => go(at, true);

// A press or a key ends a waiting burst before what it reaches can react: it may show other data, and the zoom is not that
// graph's. A key that continues a key burst (Shift+arrow, plus, minus) or a bare modifier does not end it.
const CONTINUES = /^([-+=_]|Shift|Control|Alt|Meta)$/;
const settle = (e: Event): void => {
  if (!pendingViews.size) return;
  const k = e as KeyboardEvent;
  const plain = e.type === "keydown" && !k.ctrlKey && !k.metaKey && !k.altKey;
  // The scroller (a range input) and a focused axis end their own key runs (graphBrowserActions, Stage/axisGestureDom).
  if (plain && (CONTINUES.test(k.key) || (k.shiftKey && k.key.startsWith("Arrow")) || (e.target as Element).closest?.("[type=range], .u-axis"))) return;
  if (e.type === "keydown" && CONTINUES.test(k.key) && k.key.length > 1) return;
  if (e.type === "keydown") settleDrawn();
  else settleViews();
};
if (typeof document !== "undefined") for (const type of ["pointerdown", "keydown", "focusin"]) listenEachDocument(type, settle, true);

// What no key or press announces (an import landing mid-burst): the gesture was on a graph that is not in front any more.
useApp.subscribe((s, prev) => {
  if (pendingViews.size && (s.focusedWindowId !== prev.focusedWindowId || s.activeId !== prev.activeId || s.docEpoch !== prev.docEpoch)) settleViews(true);
});
useApp.setState({}); // the Undo and Redo labels were read without this module
