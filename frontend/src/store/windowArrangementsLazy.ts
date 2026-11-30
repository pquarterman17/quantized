// The eager handle on lib/windowArrangement.ts, in the shape of store/windowOverlaysLazy.ts: a spatial page exists only
// after an Origin graph apply, whose lazy chunk (store/originApplyPanels.ts) imports that module and registers it here.
// The focus handoff (store/windowFocus.ts) calls it synchronously through `arrangementsNow` and skips it until a page
// has ever been made, so the module costs nothing at startup.

type Arrangements = typeof import("../lib/windowArrangement");

let mod: Arrangements | null = null;

export const registerArrangements = (m: Arrangements): void => void (mod = m);
export const arrangementsNow = (): Arrangements | null => mod;
