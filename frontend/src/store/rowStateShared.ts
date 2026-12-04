// The helpers the row-state actions share between the eager slice (store/rowState.ts) and the
// on-demand bodies (store/rowStateRun.ts, bundle diet slice 39): the dataset lookup and the
// per-key edit epochs a Clear uses to supersede a queued write.
import type { Dataset } from "../lib/types";
import type { AppState } from "./useApp";

/** The dataset `id` names, or null. A lookup ONLY: each action below calls
 *  `resolvePendingEdit` itself rather than going through a wrapper.
 *
 *  That is deliberate, and sabotage is what found it. `architecture.test.ts`'s
 *  pending-edit ratchet detects a boundary by walking back from the offending
 *  updater for the literal `resolvePendingEdit` inside the SAME action — a
 *  wrapper hid the call, so every writer in this file was reported unguarded
 *  even though all five were guarded. Naming the real function at each site is
 *  what lets the ratchet VERIFY the guard rather than take its word, and it
 *  matches `store/pendingEdit.ts`'s header: one rule, one home, called
 *  directly, never re-expressed. A null lookup ABORTS rather than falling
 *  through, so a stale id cannot leave a dead undo entry behind. */
export function datasetOf(get: () => AppState, id: string): Dataset | null {
  return get().datasets.find((d) => d.id === id) ?? null;
}

// A clear is allowed immediately on a pending preview. It must also supersede
// older queued writes, or the old write would land after the newer Clear once
// full data arrives. Exclusions and filters have independent intent streams.
const editEpochs = new Map<string, number>();
export const editEpoch = (key: string): number => editEpochs.get(key) ?? 0;
export const invalidateEdits = (key: string): void => { editEpochs.set(key, editEpoch(key) + 1); };
