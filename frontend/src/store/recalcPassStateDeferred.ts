// The half of `./recalcPassState` that only lazy chunks call, moved verbatim so it ships with them and not in
// the startup chunk. `./recalcPassState` re-exports it, so importers name that module.

import { writing } from "./recalcPassState";

/** The pass is about to run a write that calls `touchDataset(id)` itself. */
export function beginPassWrite(id: string): void {
  writing.add(id);
}

export function endPassWrite(id: string): void {
  writing.delete(id);
}
