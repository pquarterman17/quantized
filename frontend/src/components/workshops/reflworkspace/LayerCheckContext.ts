// The fit plan the workspace would run now, for the parts of the sample that can ask "do I need this?", and the reduced chi-squared the
// table stands at (the fit's, or the starting one): a check cannot judge a fit that poor. ReflWorkspace provides it.
import { createContext, useContext } from "react";

import type { ReflWsRunPlan } from "./useReflWsRun";

export interface CheckContext {
  plan: ReflWsRunPlan | null;
  reduced: number | null;
  /** The reduced chi-squared of the fit on show while it is current (the check's "With" must reproduce it), else null. */
  fitReduced?: number | null;
}

export const LayerCheckContext = createContext<CheckContext>({ plan: null, reduced: null });
export const useCheckContext = (): CheckContext => useContext(LayerCheckContext);
export const useCheckPlan = (): ReflWsRunPlan | null => useContext(LayerCheckContext).plan;
