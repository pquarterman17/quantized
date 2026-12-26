// The half of `./download` that only lazy chunks call, moved verbatim so it ships with them and not in
// the startup chunk. `./download` re-exports it, so importers name that module.

import { saves, lastSaved } from "./download";

/** The last file `saveBlob` announced, if it has saved one since `mark`. */
export const savedSince = (mark: number): string | null => (saves > mark ? lastSaved : null);

export const saveMark = (): number => saves;
