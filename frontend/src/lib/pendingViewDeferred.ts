// The half of `./pendingView` that only lazy chunks call, moved verbatim so it ships with them and not in
// the startup chunk. `./pendingView` re-exports it, so importers name that module.

import { pendingViews } from "./pendingView";

/** Settle (or drop) every unfinished gesture; true when one is still held. */
export const settleViews = (drop?: boolean): boolean => [...pendingViews].map((settle) => settle(drop) === true).includes(true);
