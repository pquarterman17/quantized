// The exact store state on either side of a view step. The step itself holds the DRAWN limits (an auto axis as the numbers
// on screen, which is what Previous view returns to); undo and redo must return the store to what it held, so an auto axis
// goes back to auto and every tick step and right-axis range comes back with it. Lazy (./undoRoute, ./historyPair).

import { storedView, type StoredView, type ViewHistoryEntry } from "./viewHistory";
import type { AppState } from "./useApp";

export const same = (a: unknown, b: unknown): boolean => JSON.stringify(a ?? null) === JSON.stringify(b ?? null);

// What was live when Ctrl+Shift+Z / Ctrl+Z last moved a step: it replaces what the recording can only derive.
const redoneFrom = new WeakMap<ViewHistoryEntry, StoredView>();
const undoneFrom = new WeakMap<ViewHistoryEntry, StoredView>();
export const noteUndone = (step: ViewHistoryEntry, s: AppState): void => void undoneFrom.set(step, storedView(s));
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

/** The store just after `step`. */
export function stateAfter(step: ViewHistoryEntry): StoredView {
  const { after, live } = step;
  return undoneFrom.get(step) ?? {
    xLim: after.xLim,
    yLim: after.yLim,
    xStep: null,
    yStep: null,
    ...(after.y2Lim === undefined ? { y2Lim: live.y2Lim, y2Step: live.y2Step } : { y2Lim: after.y2Lim, y2Step: null }),
    yAxes: live.yAxes.map((a, i) => (after.yN && i + 3 in after.yN ? { ...a, lim: after.yN[i + 3], step: null } : a)),
  };
}

/** The patch that puts `to` on the live plot. Only the ranges of the Y3+ axes are a view's: the axes themselves stay. */
export function showStored(s: AppState, to: StoredView): Partial<AppState> {
  return { ...to, yAxes: s.yAxes.map((a, i) => (to.yAxes[i] ? { ...a, lim: to.yAxes[i].lim, step: to.yAxes[i].step } : a)) };
}
