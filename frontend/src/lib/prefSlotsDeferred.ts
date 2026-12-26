// The half of `./prefSlots` that only lazy chunks call, moved verbatim so it ships with them and not in
// the startup chunk. `./prefSlots` re-exports it, so importers name that module.

import { synced, declared, type PrefSlot } from "./prefSlots";

/** The slots mirrored to the server prefs file. */
export const syncedPrefSlots = (): string[] => [...synced];

/** Every slot declared with `definePrefSlot` so far (Preferences ▸ Reset all). */
export const allPrefSlots = (): readonly PrefSlot<object>[] => declared;
