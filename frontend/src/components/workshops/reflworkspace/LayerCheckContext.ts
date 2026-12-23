// The fit plan the workspace would run now, for the parts of the sample that can ask "do I need this?" (ReflWorkspace provides it).
import { createContext, useContext } from "react";

import type { ReflWsRunPlan } from "./useReflWsRun";

export const LayerCheckContext = createContext<ReflWsRunPlan | null>(null);
export const useCheckPlan = (): ReflWsRunPlan | null => useContext(LayerCheckContext);
