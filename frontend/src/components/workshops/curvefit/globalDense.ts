// Global fit: each series' curve on a dense grid (lib/fitDense.ts), from its own model and fitted parameters.

import { withDenseModel } from "../../../lib/fitDenseModel";
import { fullPlottedX } from "../../../lib/fitselectionActions";
import type { GlobalFitResult } from "../../../lib/api/globalFit";
import type { DataStruct, FitOverlay } from "../../../lib/types";
import type { GlobalModel } from "./useGlobalFit";

/** `overlays` with their dense curves; a series whose model or parameters are not known keeps its rows. */
export function denseGlobalOverlays(
  overlays: readonly FitOverlay[],
  data: readonly DataStruct[],
  models: readonly GlobalModel[],
  fit: Pick<GlobalFitResult, "params" | "paramNames">,
): Promise<FitOverlay[]> {
  return Promise.all(overlays.map((own, i) => {
    const m = models[i];
    const idx = m?.paramNames.map((n) => fit.paramNames.indexOf(n)) ?? [];
    const params = idx.map((j) => fit.params[i]?.[j]);
    const ok = m && data[i] && params.length > 0 && params.every((v) => typeof v === "number" && Number.isFinite(v));
    return ok ? withDenseModel(own, fullPlottedX(data[i]!, own.binding.xKey), m.equation ? { equation: m.equation, params: params as number[] } : { model: m.name, params: params as number[] }) : Promise.resolve(own);
  }));
}
