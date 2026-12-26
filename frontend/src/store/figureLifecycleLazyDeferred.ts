// The half of `./figureLifecycleLazy` that only lazy chunks call, moved verbatim so it ships with them and not in
// the startup chunk. `./figureLifecycleLazy` re-exports it, so importers name that module.

import { loader } from "./figureLifecycleLazy";

/** Start loading the figure actions (a no-op once loaded). */
export const warmFigureLifecycle = (): Promise<void> => loader?.warm() ?? Promise.resolve();
