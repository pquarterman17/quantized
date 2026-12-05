// The `.dwk` sanitizer of lib/libraryDetailsColumns.ts, moved verbatim (bundle diet slice 40): only the
// workspace parse and the load body call it, both from lazy chunks. Importers name this module directly.
import { defaultVisibleDetailsColumnKeys, LIBRARY_DETAILS_COLUMNS, type LibraryDetailsColumnKey } from "./libraryDetailsColumns";

const KNOWN_COLUMN_KEYS = new Set<string>(LIBRARY_DETAILS_COLUMNS.map((c) => c.key));

/** PR L slice 2 (L0.56's "persist the Details column selection"): sanitize a
 *  `.dwk`-loaded column list the same defensive way `sanitizeCollections`/
 *  `sanitizeSmartFolders` treat their own arrays — drop anything that isn't a
 *  recognized column key (a hand-edited doc, or a key retired since the doc
 *  was saved), never throw. `undefined`/malformed input (an older doc, or one
 *  with no field at all) falls back to today's seven-column default so an
 *  existing session's table renders unchanged. */
export function sanitizeVisibleDetailsColumns(value: unknown): LibraryDetailsColumnKey[] {
  if (!Array.isArray(value)) return defaultVisibleDetailsColumnKeys();
  const kept = value.filter((v): v is LibraryDetailsColumnKey => typeof v === "string" && KNOWN_COLUMN_KEYS.has(v));
  return kept;
}
