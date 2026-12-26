// The half of `./cellEdit` that only lazy chunks call, moved verbatim so it ships with them and not in
// the startup chunk. `./cellEdit` re-exports it, so importers name that module.

import { warmMoreActions } from "./moreActionsLazy";
import { loader } from "./cellEdit";

/** Start loading the cell-edit bodies (a no-op once loaded). The worksheet also calls the on-demand row
 *  exclusion and selection actions (store/moreActionsRun.ts), so this one warm point starts that load too
 *  (bundle diet slice 39). */
export const warmCellEdit = (): Promise<void> => (void warmMoreActions(), loader?.warm() ?? Promise.resolve());
