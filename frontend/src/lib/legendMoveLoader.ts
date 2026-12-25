// The legend box's hand move (store/legendMove) stays out of the eager bundle: the legend fetches it when it
// mounts, so a press or a key runs it at once. A gesture that beats the chunk does nothing (never a late drag,
// which would follow a released mouse); the next one lands.

import { onLoadFailure, runLazy } from "./runLazy";

type LegendMove = typeof import("../store/legendMove");

let loaded: LegendMove | undefined;
const load = (): Promise<LegendMove> => import("../store/legendMove").then((m) => (loaded = m));

export const preloadLegendMove = (): Promise<unknown> => load().catch(() => undefined);

export function withLegendMove(run: (m: LegendMove) => void): void {
  if (loaded) run(loaded);
  else void runLazy("Loading legend move…", load).then(undefined, onLoadFailure);
}
