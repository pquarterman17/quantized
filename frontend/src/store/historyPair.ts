// A gesture recorded in BOTH stacks (Ctrl+Z and Previous view) is one step: moving through one moves the other, so
// neither is left with a step that does nothing. Lazy: only the gesture that records such a step imports it, and the
// store asks it through `viewPairing` (./historyNav).

import type { HistoryEntry, ViewHistoryEntry } from "./history";
import type { PlotView, PlotWindow } from "../lib/plotview";
import { endRun, markNavUndoable, stampOf, takesNav, viewPairing } from "./historyNav";
import type { HistorySnapshot } from "./historySnapshot";
import { useApp, type AppState } from "./useApp";
import { editMade, madeAt, noteMade, noteRedone, noteUndone, same, showStored, stateAfter, stateBefore, wasUndoneFrom } from "./viewExact";
import { movedStep, ownStep, type StoredView } from "./viewHistory";
import { plotWindowDatasetId, plotWindowView, syncPlotWindow } from "./windowDocuments";

const paired = new WeakMap<HistorySnapshot, ViewHistoryEntry>();

let pairing = false;

/** Run the `recordView` of a gesture that pairs its step (any other new view step buries the older pairs). */
export function recordPairedView(record: () => void): void {
  pairing = true;
  try {
    record();
  } finally {
    pairing = false;
  }
}

/** The view step the edit entry of `snap` stands beside, if any. */
export const pairedStep = (snap: HistorySnapshot): ViewHistoryEntry | undefined => paired.get(snap);

/** The steps already taken back that a new one ended: out of both stacks, yet a snapshot may still hold their ranges. */
const replaced = new WeakMap<ViewHistoryEntry, ViewHistoryEntry[]>();
const withReplaced = (steps: readonly ViewHistoryEntry[]): ViewHistoryEntry[] => steps.flatMap((e) => [e, ...(replaced.get(e) ?? [])]);

/** Of the ended steps (oldest first), those an edit can still tell apart: of steps with no edit made between them the first
 *  stands for all. So zooming and going back, however often, keeps no more of them than there are edits. */
function distinct(steps: ViewHistoryEntry[], edits: readonly HistoryEntry[]): ViewHistoryEntry[] {
  const at = edits.flatMap((e) => [e.seq, editMade(e)]);
  const kept: ViewHistoryEntry[] = [];
  for (const e of steps) {
    const from = kept.length ? madeAt(kept.at(-1)!) ?? 0 : -1;
    if (at.some((n) => n > from && n < stampOf(e)) || !kept.length) kept.push(e);
  }
  return kept;
}

// Steps made before this module was in.
for (const e of [...useApp.getState().viewHistory, ...useApp.getState().viewFuture]) noteMade(e, stampOf(e));

// A plain zoom or pan puts its view step above the paired ones of its graph: undoing their edit entries would then move
// nothing, so they go, as under Back view (`through`).
useApp.subscribe((s, prev) => {
  const step = s.viewHistory.at(-1);
  if (!step || s.viewHistory === prev.viewHistory) return;
  if (prev.viewHistory.includes(step) || prev.viewFuture.includes(step)) return; // Back / Next view, not a new step
  noteMade(step, stampOf(step));
  const ended = withReplaced(prev.viewFuture.filter((e) => !s.viewFuture.includes(e))).sort((a, b) => (madeAt(a) ?? 0) - (madeAt(b) ?? 0));
  replaced.set(step, distinct(ended, [...s.history, ...s.future]));
  if (pairing) return;
  const live = (e: HistoryEntry): boolean => paired.get(e.snapshot)?.win !== step.win;
  if (s.history.every(live) && s.future.every(live)) return;
  const history = s.history.filter(live);
  // A coalescing run that resurfaces is finished: the next edit must not fold into it.
  useApp.setState({ history, ...(history.at(-1) === s.history.at(-1) ? {} : endRun({ history })), future: s.future.filter(live) });
});

/** Pair the edit entry `snap` with the view entry the same gesture recorded. */
export function pairViewStep(snap: HistorySnapshot, step: ViewHistoryEntry): void {
  paired.set(snap, step);
}

type ExtraY = Pick<StoredView, "y2Lim" | "y2Step" | "yAxes">;

/** The right ranges after an edit that a zoom followed is undone or redone. `edge` is the store between the two: where the
 *  snapshot (`back`) holds the same range, the edit never touched it and the zoom's (`live`) stays. */
function keptExtraY(back: ExtraY, live: ExtraY, edge: ExtraY): ExtraY {
  const y2 = same([back.y2Lim, back.y2Step], [edge.y2Lim, edge.y2Step]) ? live : back;
  return {
    y2Lim: y2.y2Lim,
    y2Step: y2.y2Step,
    yAxes: back.yAxes.length !== live.yAxes.length ? back.yAxes : back.yAxes.map((a, i) => {
      const [e, l] = [edge.yAxes[i], live.yAxes[i]];
      return e && same([a.lim, a.step], [e.lim, e.step]) ? { ...a, lim: l.lim, step: l.step } : a;
    }),
  };
}

/** The right ranges of a snapshot taken under zooms that Previous view has since taken back (`undone`, in that order). */
function withoutUndone(view: ExtraY, undone: ViewHistoryEntry[]): ExtraY {
  let { y2Lim, y2Step, yAxes } = view;
  for (const e of undone) {
    const was = stateBefore(e);
    if (e.after.y2Lim !== undefined && same(y2Lim, e.after.y2Lim)) ({ y2Lim, y2Step } = was);
    yAxes = yAxes.map((a, i) => (e.after.yN && i + 3 in e.after.yN && was.yAxes[i] && same(a.lim, e.after.yN[i + 3]) ? { ...a, lim: was.yAxes[i].lim, step: was.yAxes[i].step } : a));
  }
  return { y2Lim, y2Step, yAxes };
}

function withExtraY(w: PlotWindow, kept: ExtraY): PlotWindow {
  const view = plotWindowView(w);
  return same([view.y2Lim, view.y2Step, view.yAxes], [kept.y2Lim, kept.y2Step, kept.yAxes]) ? w : syncPlotWindow(w, { ...view, ...kept });
}

/** Previous view leaves the ranges as DRAWN, where the store before `step` may have held auto. An edit whose undo takes the
 *  limits with it, but only while they are as it left them, is told what they will be instead. */
function expectDrawn(s: AppState, step: ViewHistoryEntry): void {
  const { before, live } = step;
  const was = { ...s, ...stateBefore(step) };
  for (const e of s.history) {
    if (editMade(e) < (madeAt(step) ?? 0) && e.snapshot.focusedWindowId === step.win && takesNav(was, e.snapshot))
      markNavUndoable(e.snapshot, { xLim: before.xLim, yLim: before.yLim, xStep: live.xStep, yStep: live.yStep });
  }
}

viewPairing.current = {
  // The redo (or undo) counterpart of a paired entry stands for the same view step.
  mirror: (from, to) => {
    const step = paired.get(from);
    if (step) paired.set(to, step);
    const { history, future } = useApp.getState();
    const at = madeAt(from) ?? [history.at(-1), future.at(-1), ...history, ...future].find((e) => e?.snapshot === from)?.seq;
    if (at !== undefined) noteMade(to, at);
  },
  // Undo / redo of a paired entry moves the view entry too, when the limits go back with it.
  stacks: (s, snap, dir) => {
    const step = paired.get(snap);
    if (!step || ownStep(s, dir === "redo") !== step || !takesNav(s, snap)) return {};
    return movedStep(s, step, dir === "redo");
  },
  keepExtraY: (s, top, patch) => {
    const own = paired.get(top.snapshot);
    const steps = withReplaced([...s.viewHistory, ...s.viewFuture])
      .filter((e) => e !== own && stampOf(e) > top.seq && e.doc === patch.docEpoch && (e.after.y2Lim !== undefined || e.after.yN))
      .sort((a, b) => stampOf(a) - stampOf(b));
    if (!steps.length || !patch.plotWindows) return {};
    // A step made since `top` met the store as the edit left it when it was MADE; an older one, when it was moved.
    const isNew = (e: ViewHistoryEntry): boolean => (madeAt(e) ?? 0) > top.seq;
    const since = (e: ViewHistoryEntry): number => (isNew(e) ? madeAt(e)! : stampOf(e));
    // Zooms the snapshot was taken under, and that are taken back now: made BEFORE the edit, moved after it.
    const under = (e: ViewHistoryEntry): boolean => !s.viewHistory.includes(e) && (madeAt(e) ?? Infinity) < editMade(top);
    let front: Partial<AppState> = {};
    const plotWindows = patch.plotWindows.map((w) => {
      const was = s.plotWindows.find((l) => l.id === w.id);
      const ds = plotWindowDatasetId(w);
      const mine = steps.filter((e) => e.win === w.id && e.ds === ds);
      const [first] = [...mine].sort((a, b) => since(a) - since(b));
      if (!was || !first || plotWindowDatasetId(was) !== ds) return w;
      const isFront = w.id === patch.focusedWindowId;
      const back = withoutUndone(isFront ? (patch as PlotView) : plotWindowView(w), mine.filter(under));
      const kept = keptExtraY(back, w.id === s.focusedWindowId ? s : plotWindowView(was), isNew(first) || s.viewHistory.includes(first) ? stateBefore(first) : stateAfter(first));
      if (isFront) front = kept;
      return withExtraY(w, kept);
    });
    return { ...front, plotWindows };
  },
  walked: (s, step, next) => {
    if (!next) expectDrawn(s, step);
    const back = next && wasUndoneFrom(step, s);
    (next ? noteRedone : noteUndone)(step, s);
    return back ? showStored(s, step, back) : {};
  },
  // Previous / Next view arriving at a paired step: true when undo / redo has done it (the entry is on top of the edit
  // stack). A step buried under later edits drops its edit entry instead: there would be nothing left to undo.
  through: (get, set, dir) => {
    const s = get();
    const step = ownStep(s, dir === "forward");
    if (!step) return false;
    const mine = (e: HistoryEntry): boolean => paired.get(e.snapshot) === step;
    const top = (dir === "back" ? s.history : s.future).at(-1);
    if (top && mine(top) && takesNav(s, top.snapshot)) {
      if (dir === "back") s.undo();
      else s.redo();
      return true;
    }
    if (dir === "back" && s.history.some(mine)) set({ history: s.history.filter((e) => !mine(e)) });
    if (dir === "forward" && s.future.some(mine)) set({ future: s.future.filter((e) => !mine(e)) });
    return false;
  },
};
