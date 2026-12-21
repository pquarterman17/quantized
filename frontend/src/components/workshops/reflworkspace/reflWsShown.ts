// Reflectometry workspace: which fit the plot and results panes show. The live
// fit (with its DREAM bands) while there is one, else the saved fit picked in
// the history. Pure.

import type { ReflFitResult } from "../../../lib/api/reflectivity";
import type { ReflFitRecord } from "../reflectivity/reflFitRecord";
import { fromFitResult, fromSavedCurves, type WsBandsLike, type WsPlotInput } from "./reflWsPlots";

export function shownPlotInput(live: ReflFitResult | null, bands: WsBandsLike | null, saved: ReflFitRecord | null): WsPlotInput | null {
  if (live) return fromFitResult(live, bands);
  if (saved?.curves) return fromSavedCurves(saved.curves, saved.result.weighting);
  return null;
}
