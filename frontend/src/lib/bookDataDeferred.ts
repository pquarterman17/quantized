// The half of `./bookData` that only lazy chunks call, moved verbatim so it ships with them and not in
// the startup chunk. `./bookData` re-exports it, so importers name that module.

import type { BookSource, Dataset } from "./types";
import { _bookFetches, sameBookSource, bookRequestKey, _bookErrors, _installed, lineageOf } from "./bookData";

/** Settles (never rejects) when the fetch currently in flight for `id`'s
 *  `source` does; null when none is. Lets a view that kicked
 *  `ensureBookData` ask `lastBookError` afterwards (the worksheet's banner). */
export function bookFetchSettled(id: string, source: BookSource): Promise<void> | null {
  const p = _bookFetches.get(bookRequestKey(id, source));
  return p ? p.then(() => undefined, () => undefined) : null;
}

/** Did the last fetch of `id`'s `source` fail with exactly this rejection? By
 *  IDENTITY, not message text (BUG-009): two books can fail in the same words
 *  ("Failed to fetch"), and an older failure of a different book must never be
 *  named as the cause of this one. The fetch is single-flight, so a rejection
 *  object belongs to exactly one book. */
export function failedWith(id: string, source: BookSource, e: unknown): boolean {
  const rec = _bookErrors.get(id);
  return rec != null && rec.error === e && sameBookSource(rec.source, source);
}

/** The identity of the book a dataset's rows come from, while they are still the
 *  lazy book's own: the pending preview, or the data an install wrote and nothing
 *  has edited since. null for every other dataset. A run key uses it so the
 *  install of the same source is not mistaken for an edit (and an edit still is). */
export function lazyLineage(ds: Dataset): string | null {
  if (ds.pending) return lineageOf(ds.pending);
  const rec = _installed.get(ds.data)?.get(ds.id);
  return rec && rec.epoch === ds.installEpoch ? rec.lineage : null;
}
