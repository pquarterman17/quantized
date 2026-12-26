// The half of `./historyNav` that only lazy chunks call, moved verbatim so it ships with them and not in
// the startup chunk. `./historyNav` re-exports it, so importers name that module.

import { type NavigationView } from "../lib/plotview";
import type { HistorySnapshot } from "./historySnapshot";
import { expected, floor, stamps } from "./historyNav";

export const editFloor = (): number => floor;

export const stampOf = (step: object): number => stamps.get(step) ?? 0;

/** Mark `snap` (the snapshot a gesture just recorded): restoring it also
 *  restores its limits while the live navigation still equals `after`. */
export function markNavUndoable(snap: HistorySnapshot, after: NavigationView): void {
  expected.set(snap, after);
}

/** Does the entry of `snap` take the X / Y range with it? */
export const ownsNav = (snap: HistorySnapshot): boolean => expected.has(snap);
