// The exact store state on either side of a view step. The step itself holds the DRAWN limits (an auto axis as the numbers
// on screen, which is what Previous view returns to); undo and redo must return the store to what it held, so an auto axis
// goes back to auto and every tick step and right-axis range comes back with it. Lazy (./undoRoute, ./historyPair).

import type { HistoryEntry } from "./history";
import { ownsNav, stampOf } from "./historyNav";
import { storedView, type StoredView, type ViewHistoryEntry } from "./viewHistory";
import type { AppState } from "./useApp";

export const same = (a: unknown, b: unknown): boolean => JSON.stringify(a ?? null) === JSON.stringify(b ?? null);

// When a step was FIRST made. Its number (./historyNav) follows every move; this does not, and an edit passes it on to the
// snapshot its undo or redo leaves in its place (./historyPair).
const made = new WeakMap<object, number>();
export const madeAt = (what: object): number | undefined => made.get(what);
export const noteMade = (what: object, at: number): void => void (made.has(what) || made.set(what, at));

export const editMade = (e: HistoryEntry): number => made.get(e.snapshot) ?? e.seq;

// What was live when a step was last brought back / taken away: it replaces what the recording can only derive.
const redoneFrom = new WeakMap<ViewHistoryEntry, StoredView>();
const undoneFrom = new WeakMap<ViewHistoryEntry, { on: number; view: StoredView }>();
/** What was live when `step` was taken away, while the edit it stood on is in force: undone since, its ranges went with it. */
export function wasUndoneFrom(step: ViewHistoryEntry, s: AppState): StoredView | undefined {
  const note = undoneFrom.get(step);
  return note && (note.on === 0 || s.history.some((e) => editMade(e) === note.on)) ? note.view : undefined;
}
/** The zoom is no longer on screen: the window showed other data since, which put its axes back on auto unrecorded. (A
 *  newer edit that set the ranges itself, to auto, is recorded.) */
export const isDropped = (s: AppState, step: ViewHistoryEntry): boolean =>
  !s.xLim && !s.yLim && !!(step.after.xLim || step.after.yLim) && !s.history.some((e) => e.seq > stampOf(step) && ownsNav(e.snapshot) && e.snapshot.focusedWindowId === step.win);
export const noteUndone = (step: ViewHistoryEntry, s: AppState): void => {
  if (isDropped(s, step)) undoneFrom.delete(step); // then `after` is the zoom to bring back, not the auto axes
  else undoneFrom.set(step, { on: s.history.length ? editMade(s.history.at(-1)!) : 0, view: storedView(s) });
};
export const noteRedone = (step: ViewHistoryEntry, s: AppState): void => {
  redoneFrom.set(step, storedView(s));
  undoneFrom.delete(step);
};

/** The store just before `step`. A gesture that painted into the store as it went (the scroller) had already written its
 *  end when it was recorded: there `before` is what the store held. */
export function stateBefore(step: ViewHistoryEntry): StoredView {
  const { before, after, live } = step;
  const lim = <K extends "xLim" | "yLim" | "y2Lim">(k: K): StoredView[K] =>
    (before[k] !== undefined && same(live[k], after[k]) ? before[k] : live[k]) as StoredView[K];
  return redoneFrom.get(step) ?? {
    ...live,
    xLim: lim("xLim"),
    yLim: lim("yLim"),
    y2Lim: lim("y2Lim"),
    yAxes: live.yAxes.map((a, i) => (before.yN && i + 3 in before.yN && same(a.lim, after.yN?.[i + 3]) ? { ...a, lim: before.yN[i + 3] } : a)),
  };
}

/** The store just after `step`; `s`: as it was when the step was taken away, if that still stands. */
export function stateAfter(step: ViewHistoryEntry, s?: AppState): StoredView {
  const { after, live } = step;
  return (s ? wasUndoneFrom(step, s) : undoneFrom.get(step)?.view) ?? {
    xLim: after.xLim,
    yLim: after.yLim,
    xStep: null,
    yStep: null,
    ...(after.y2Lim === undefined ? { y2Lim: live.y2Lim, y2Step: live.y2Step } : { y2Lim: after.y2Lim, y2Step: null }),
    yAxes: live.yAxes.map((a, i) => (after.yN && i + 3 in after.yN ? { ...a, lim: after.yN[i + 3], step: null } : a)),
  };
}

/** The patch that puts one side of `step` on the live plot. The right axes it never moved keep their ranges: those are
 *  edits, which may have come since. */
export function showStored(s: AppState, { after }: ViewHistoryEntry, to: StoredView): Partial<AppState> {
  const { y2Lim, y2Step, yAxes, ...xy } = to;
  return {
    ...xy,
    ...(after.y2Lim === undefined ? {} : { y2Lim, y2Step }),
    ...(after.yN ? { yAxes: s.yAxes.map((a, i) => (yAxes[i] && i + 3 in after.yN! ? { ...a, lim: yAxes[i].lim, step: yAxes[i].step } : a)) } : {}),
  };
}
