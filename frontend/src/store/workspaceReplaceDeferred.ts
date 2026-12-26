// The half of `./workspaceReplace` that only lazy chunks call, moved verbatim so it ships with them and not in
// the startup chunk. `./workspaceReplace` re-exports it, so importers name that module.

import { listeners } from "./workspaceReplace";

export function announceWorkspaceReplace(): void {
  for (const fn of listeners) fn();
}
