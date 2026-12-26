// The half of `./help` that only lazy chunks call, moved verbatim so it ships with them and not in
// the startup chunk. `./help` re-exports it, so importers name that module.

import { useHelp } from "./help";

/** Open searchable Help pre-filtered from an Inspector/workshop context. */
export function openHelpTopic(query: string): void {
  useHelp.getState().openTopic(query);
}
