// The half of `./originTextSize` that only lazy chunks call, moved verbatim so it ships with them and not in
// the startup chunk. `./originTextSize` re-exports it, so importers name that module.

import { TICK_RATIO, ratioOf } from "./originTextSize";

/** The ratio of an imported note (its `look`: `pt` its size, `tk` the page's tick size, else `tp` the axis title's) or undefined for a note that is not
 *  an Origin note (a size the user set, a plain note). A note saved before `tk` existed has the title's size: its tick size is that times 0.9; with neither it
 *  draws at the tick size itself. */
export const noteRatio = (look: { pt?: number; fw?: number; tk?: number; tp?: number } | undefined): number | undefined =>
  look && (look.pt as number) > 0 && (look.fw || look.tk || look.tp) ? ratioOf(look.pt, look.tk || (look.tp ?? NaN) * TICK_RATIO) : undefined;
