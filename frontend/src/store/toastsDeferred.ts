// The half of `./toasts` that only lazy chunks call, moved verbatim so it ships with them and not in
// the startup chunk. `./toasts` re-exports it, so importers name that module.

import { totalCount, errorCount, lastErrorAt } from "./toasts";

export function notificationCounts(): {
  totalCount: number;
  errorCount: number;
  lastErrorAt: number | null;
} {
  return { totalCount, errorCount, lastErrorAt };
}
