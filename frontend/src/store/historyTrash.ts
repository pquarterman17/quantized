// A Trash restore is one undo step, and Ctrl+Z must not lose the object. `trash` is outside the undo snapshot
// (a purge is permanent), so a plain snapshot restore would remove the restored object AGAIN while its entry stayed
// consumed: the one sequence that turns "recoverable" into "gone". This records, per entry, which trash entries the
// restore consumed: applying the pre-restore snapshot puts them back, applying its counterpart takes them out again.
//
// A WeakMap, not a field on `HistorySnapshot`, for the reason store/historyNav.ts gives: bookkeeping about one entry.

import { evictTrash, trashEntryId, type TrashEntry } from "./trash";
import type { HistorySnapshot } from "./historySnapshot";
import type { AppState } from "./useApp";

interface TrashMark { entries: readonly TrashEntry[]; inTrash: boolean }
const marks = new WeakMap<HistorySnapshot, TrashMark>();

/** Mark `snap` (the pre-restore snapshot): applying it puts `consumed` back into the Trash. */
export function markTrashRestore(snap: HistorySnapshot, consumed: readonly TrashEntry[]): void {
  marks.set(snap, { entries: consumed, inTrash: true });
}

/** Carry the mark to the counterpart snapshot with the opposite sense. */
export function mirrorTrash(from: HistorySnapshot, to: HistorySnapshot): void {
  const m = marks.get(from);
  if (m) marks.set(to, { entries: m.entries, inTrash: !m.inTrash });
}

/** The `trash` patch for applying `snap`: nothing for an ordinary entry. */
export function trashPatch(s: AppState, snap: HistorySnapshot): Partial<AppState> {
  const m = marks.get(snap);
  if (!m) return {};
  const ids = new Set(m.entries.map(trashEntryId));
  const rest = s.trash.filter((e) => !ids.has(trashEntryId(e)));
  return { trash: m.inTrash ? evictTrash([...m.entries, ...rest], Date.now()) : rest };
}
