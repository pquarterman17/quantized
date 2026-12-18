// The family of an import-failure toast (one per failed file) and its removal once that file has imported.
// Kept out of store/toasts.ts: a failure to tidy a toast must never fail an import (and the many suites that mock the toasts
// module with `toast` alone must keep importing).
import { useToasts } from "./toasts";

/** The family of the failure toast for file `name`. */
export const importFailureFamily = (name: string): string => `import-failure:${name}`;

/** Take down the failure toast of `name`: an earlier failure of a file that has since imported is stale. Never throws. */
export function dropImportFailureToast(name: string): void {
  try {
    const family = importFailureFamily(name);
    if (useToasts.getState().toasts.some((t) => t.family === family)) {
      useToasts.setState((s) => ({ toasts: s.toasts.filter((t) => t.family !== family) }));
    }
  } catch {
    /* a mocked or unavailable toast store: nothing to tidy */
  }
}
