// The half of `./removeFormulaLazy` that only lazy chunks call, moved verbatim so it ships with them and not in
// the startup chunk. `./removeFormulaLazy` re-exports it, so importers name that module.

import { loader } from "./removeFormulaLazy";

/** Start loading the removal body (a no-op once loaded). */
export const warmRemoveFormula = (): Promise<void> => loader?.warm() ?? Promise.resolve();
