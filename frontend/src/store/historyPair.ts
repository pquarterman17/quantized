// A gesture recorded in BOTH stacks (Ctrl+Z and Previous view) is one step: moving through one moves the other, so
// neither is left with a step that does nothing. Lazy: only the gesture that records such a step imports it, and the
// store asks it through `viewPairing` (./historyNav).

import type { HistoryEntry, ViewHistoryEntry } from "./history";
import { takesNav, viewPairing } from "./historyNav";
import type { HistorySnapshot } from "./historySnapshot";
import { useApp } from "./useApp";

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

// A plain zoom or pan puts its view step above the paired ones: undoing their edit entries would then move nothing, so
// they go, as under Back view (`through`).
useApp.subscribe((s, prev) => {
  const step = s.viewHistory.at(-1);
  if (pairing || !step || s.viewFuture.length || s.viewHistory === prev.viewHistory) return;
  if (prev.viewHistory.includes(step) || prev.viewFuture.includes(step)) return; // Back / Next view, not a new step
  const live = (e: HistoryEntry): boolean => !paired.has(e.snapshot);
  if (s.history.every(live) && s.future.every(live)) return;
  const history = s.history.filter(live);
  const top = history.at(-1);
  // A coalescing run that resurfaces is finished: the next edit must not fold into it.
  if (top?.coalesceKey && top !== s.history.at(-1)) history[history.length - 1] = { label: top.label, snapshot: top.snapshot, seq: top.seq };
  useApp.setState({ history, future: s.future.filter(live) });
});

/** Pair the edit entry `snap` with the view entry the same gesture recorded. */
export function pairViewStep(snap: HistorySnapshot, step: ViewHistoryEntry): void {
  paired.set(snap, step);
}

viewPairing.current = {
  // The redo (or undo) counterpart of a paired entry stands for the same view step.
  mirror: (from, to) => {
    const step = paired.get(from);
    if (step) paired.set(to, step);
  },
  // Undo / redo of a paired entry moves the view entry too, when the limits go back with it.
  stacks: (s, snap, dir) => {
    const step = paired.get(snap);
    const [from, to] = dir === "undo" ? [s.viewHistory, s.viewFuture] : [s.viewFuture, s.viewHistory];
    if (!step || from.at(-1) !== step || !takesNav(s, snap)) return {};
    const [left, gained] = [from.slice(0, -1), [...to, step]];
    return dir === "undo" ? { viewHistory: left, viewFuture: gained } : { viewFuture: left, viewHistory: gained };
  },
  // Previous / Next view arriving at a paired step: true when undo / redo has done it (the entry is on top of the edit
  // stack). A step buried under later edits drops its edit entry instead: there would be nothing left to undo.
  through: (get, set, dir) => {
    const s = get();
    const step = (dir === "back" ? s.viewHistory : s.viewFuture).at(-1);
    if (!step) return false;
    const mine = (e: HistoryEntry): boolean => paired.get(e.snapshot) === step;
    const top = (dir === "back" ? s.history : s.future).at(-1);
    if (top && mine(top) && takesNav(s, top.snapshot)) {
      if (dir === "back") s.undo();
      else s.redo();
      return true;
    }
    if (dir === "back" && s.history.some(mine)) set({ history: s.history.filter((e) => !mine(e)) });
    return false;
  },
};
