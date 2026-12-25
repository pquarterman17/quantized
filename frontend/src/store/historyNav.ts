// An edit that also moves the X/Y zoom window (the Axis popup's From / To) is
// ONE Ctrl+Z, not two. Zoom/pan normally sits outside the edit undo domain
// (lib/plotview.ts `NAV_VIEW_KEYS`: `restorePatch` keeps the LIVE navigation,
// and Alt+arrows walk the separate view history), because folding a zoom into
// every snapshot made Ctrl+Z revert a zoom the user did AFTER the edit. A
// gesture whose own Apply sets the limits opts in here: it marks the snapshot
// it recorded, along with the navigation the Apply left live. Undo / redo then
// takes the limits from the snapshot, but only while the live navigation is
// still exactly what the Apply left (a zoom performed since is respected, as
// everywhere else). The undo's counterpart snapshot (the redo entry) is
// marked in turn, expecting the navigation the undo restored.
//
// A WeakMap, not a field on `HistorySnapshot`: the snapshot is an inclusion
// allowlist of persistent state, and this is bookkeeping about one entry.

import { navigationView, type NavigationView } from "../lib/plotview";
import type { HistoryEntry } from "./history";
import type { HistorySnapshot } from "./historySnapshot";
import type { AppState } from "./useApp";
import type { ViewHistoryEntry } from "./viewHistory";

const expected = new WeakMap<HistorySnapshot, NavigationView>();
/** A gesture recorded in BOTH stacks (Ctrl+Z and Previous view) is one step. The pairing lives in the lazy
 *  ./historyPair (eager-bundle budget), which puts itself here when the first such gesture loads it. */
export interface ViewPairing {
  mirror: (from: HistorySnapshot, to: HistorySnapshot) => void;
  stacks: (s: AppState, snap: HistorySnapshot, dir: "undo" | "redo") => Partial<AppState>;
  /** The right (Y2, Y3+) ranges a zoom made after the edit `top` leaves live: they sit in edit snapshots. */
  keepExtraY: (s: AppState, top: HistoryEntry, patch: Partial<AppState>) => Partial<AppState>;
  /** A step Previous / Next view is moving: note what is live, and for Next view what it returns to when that was noted. */
  walked: (s: AppState, step: ViewHistoryEntry, next?: boolean) => Partial<AppState>;
  through: (get: () => AppState, set: (p: Partial<AppState>) => void, dir: "back" | "forward") => boolean;
}
export const viewPairing: { current?: ViewPairing } = {};

// ONE counter orders both stacks, so "what happened last" is a comparison (./undoRoute has the model). An edit entry
// carries its number as `seq`. A view step's is kept beside it, because every move through a stack numbers it again while
// the pairing needs the entry to stay the same object.
let last = 0;
let floor = 0;
const stamps = new WeakMap<object, number>();
export const nextSeq = (): number => ++last;
/** The number of a NEW edit: a view step undone before it is no longer Ctrl+Shift+Z's to redo. */
export const editSeq = (): number => (floor = ++last);
export const lastSeq = (): number => last;
export const editFloor = (): number => floor;
/** Number a view step that has just been recorded or moved. */
export const stampStep = (step: object): void => void stamps.set(step, ++last);
export const stampOf = (step: object): number => stamps.get(step) ?? 0;

/** Close the coalescing run of the newest entry, so no later edit folds into it. */
export function endRun({ history }: Pick<AppState, "history">): Partial<AppState> {
  const { coalesceKey, ...bare } = history.at(-1) ?? {};
  return coalesceKey ? { history: [...history.slice(0, -1), bare as HistoryEntry] } : {};
}

/** Mark `snap` (the snapshot a gesture just recorded): restoring it also
 *  restores its limits while the live navigation still equals `after`. */
export function markNavUndoable(snap: HistorySnapshot, after: NavigationView): void {
  expected.set(snap, after);
}

/** Does the entry of `snap` take the X / Y range with it? */
export const ownsNav = (snap: HistorySnapshot): boolean => expected.has(snap);

/** Carry the mark from the entry being undone/redone (`from`) to its
 *  counterpart (`to`, the snapshot of the state being left). Returns `to`. */
export function mirrorNav(from: HistorySnapshot, to: HistorySnapshot): HistorySnapshot {
  if (expected.has(from)) expected.set(to, navigationView(from.view));
  viewPairing.current?.mirror(from, to);
  return to;
}

/** `to` replaces the snapshot `from` of the same entry (a purged dataset taken out of it): it keeps what was noted on it. */
export function rewritten(from: HistorySnapshot, to: HistorySnapshot): HistorySnapshot {
  const after = expected.get(from);
  if (after) expected.set(to, after);
  viewPairing.current?.mirror(from, to);
  return to;
}

/** Does restoring `snap` take the limits from it (rather than keep the live ones)? */
export function takesNav(s: AppState, snap: HistorySnapshot): boolean {
  const want = expected.get(snap);
  return !!want && JSON.stringify(want) === JSON.stringify(navigationView(s));
}
