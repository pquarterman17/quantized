// The half of `./livePlot` that only lazy chunks call, moved verbatim so it ships with them and not in
// the startup chunk. `./livePlot` re-exports it, so importers name that module.

import type uPlot from "uplot";
import { main } from "./livePlot";

/** The stage's plot while it is on screen, else null. */
export const livePlot = (): uPlot | null => {
  const u = main?.deref();
  return u?.root?.isConnected ? u : null;
};
