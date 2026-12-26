// The half of `./composition` that only lazy chunks call, moved verbatim so it ships with them and not in
// the startup chunk. `./composition` re-exports it, so importers name that module.

import { type Composition } from "./composition";

/** How many panels the composition arranges (0 when absent). Cheap enough to
 *  call in a render gate. */
export function compositionPanelCount(c: Composition | null): number {
  return c === null ? 0 : c.panels.length;
}
