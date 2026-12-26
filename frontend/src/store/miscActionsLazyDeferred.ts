// The half of `./miscActionsLazy` that only lazy chunks call, moved verbatim so it ships with them and not in
// the startup chunk. `./miscActionsLazy` re-exports it, so importers name that module.

import { loader } from "./miscActionsLazy";

/** Start loading the bodies (a no-op once loaded). */
export const warmMiscActions = (): Promise<void> => loader?.warm() ?? Promise.resolve();
