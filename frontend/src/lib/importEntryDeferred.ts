// The half of `./importEntry` that only lazy chunks call, moved verbatim so it ships with them and not in
// the startup chunk. `./importEntry` re-exports it, so importers name that module.

import { type ImportPick } from "./importEntry";

/** Either shape of a pick (a bare `File[]` is the browser form), as two optionals. */
export function splitPick(pick: ImportPick | File[]): { files?: File[]; paths?: string[] } {
  return Array.isArray(pick) ? { files: pick } : pick;
}
