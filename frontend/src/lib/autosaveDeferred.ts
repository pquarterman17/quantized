// The half of `./autosave` that only lazy chunks call, moved verbatim so it ships with them and not in
// the startup chunk. `./autosave` re-exports it, so importers name that module.

import { autosaveCore, failure } from "./autosave";

/** Wipe every autosaved copy; null on success, else the reason. */
export async function clearAutosave(): Promise<string | null> {
  try {
    return await (await autosaveCore()).clearAutosave();
  } catch (e) {
    return failure(e);
  }
}
