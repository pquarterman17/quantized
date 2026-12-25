// The focused plot's own actions (they close over its live canvas), for the Action bar, which is drawn outside the
// stage. Imperative on purpose: the bar reads it on a click, and whether an action applies comes from the store.

import type { PlotStageActions } from "./usePlotStageActions";

let live: PlotStageActions | null = null;

/** Publish the mounted stage's actions; the returned function withdraws them (never a newer stage's). */
export function publishStageActions(actions: PlotStageActions): () => void {
  live = actions;
  return () => {
    if (live === actions) live = null;
  };
}

export const stageActions = (): PlotStageActions | null => live;
