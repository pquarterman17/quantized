// The half of `./droppedCurves` that only lazy chunks call, moved verbatim so it ships with them and not in
// the startup chunk. `./droppedCurves` re-exports it, so importers name that module.

import type { AnalysisResult } from "../lib/analysisResult";
import type { FitOverlay } from "../lib/types";
import { dropped } from "./droppedCurves";

export const rememberDroppedCurve = (result: AnalysisResult, overlay: FitOverlay): void => void dropped.set(result, overlay);
