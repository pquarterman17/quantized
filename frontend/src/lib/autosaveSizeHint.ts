// Why an autosave failed, when the cause is the workspace's SIZE.
//
// The autosave slot is an IndexedDB record, and Chromium refuses a record whose
// serialized value passes 133,169,152 bytes ("The serialized keys and/or value
// are too large (size=246425900 bytes, max=133169152 bytes)" -- measured on a
// 3.2M-row overlay over eight 400k-row datasets). That message names neither
// the cause nor a way out, so a size failure is rewritten here into one the
// status bar can show. Saving to a file is not the same store, so the advice is
// real: File > Save workspace still works. (The one-line test the status bar
// runs lives in autosaveSizeFlag.ts, so the eager bundle does not carry this.)

import { SIZE_ERROR_PREFIX } from "./autosaveSizeFlag";

/** Chromium's per-record IndexedDB cap, bytes. */
export const IDB_VALUE_LIMIT_BYTES = 133_169_152;

const SIZE_FAILURE = /too large|max=\d+ bytes|quota|invalid string length/i;

/** Does `e` look like a storage refusal for size (IndexedDB cap, localStorage
 *  quota, a string past the engine's length limit)? */
export function isSizeFailure(e: unknown): boolean {
  if (e instanceof RangeError) return true;
  // Duck-typed: a DOMException is not an Error in every engine.
  const { name, message } = (typeof e === "object" && e !== null ? e : {}) as { name?: unknown; message?: unknown };
  return name === "QuotaExceededError" || SIZE_FAILURE.test(typeof message === "string" ? message : typeof e === "string" ? e : "");
}

/** The error text to keep in the autosave health: a size failure explained
 *  (with the snapshot's size when known), anything else as the engine said it.
 *  A string-length failure is the workspace being too big to SERIALIZE, not the
 *  store refusing it, and says so (and keeps the engine's own words). */
export function autosaveErrorText(e: unknown, snapshotChars = 0): string {
  const said = typeof e === "object" && e !== null && "message" in e ? String((e as { message: unknown }).message) : "";
  if (!isSizeFailure(e)) return e instanceof Error ? e.message : said || "storage unavailable";
  const mb = (bytes: number) => Math.round(bytes / (1024 * 1024));
  const serialize = e instanceof RangeError || /invalid string length/i.test(said);
  const size = serialize
    ? ` (too big to serialize: ${said})`
    : snapshotChars > 0
      ? ` (this snapshot is about ${mb(snapshotChars)} MB; the browser's limit is about ${mb(IDB_VALUE_LIMIT_BYTES)} MB)`
      : "";
  return `${SIZE_ERROR_PREFIX}${size}. Remove or unlink very large datasets and overlay graphs (a graph repeats its sources' rows), or save manually with File ▸ Save workspace.`;
}
