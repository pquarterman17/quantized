// Curve Fit — Global fit: "Extend the curve across all the data" (the Fit range section). Each series' curve
// evaluated on every analysis row of its worksheet, from its own model and fitted parameters.

import { useEffect, useState } from "react";

import type { Dataset, FitOverlay } from "../../../lib/types";
import { extendedOverlay, useExtendCurve } from "./useExtendFitCurve";
import type { GlobalModel, GlobalFitRun } from "./useGlobalFit";

export function useExtendedGlobalOverlays(
  result: GlobalFitRun | null,
  stale: boolean,
  modelList: readonly GlobalModel[],
  datasets: readonly Dataset[],
): { of: GlobalFitRun; overlays: FitOverlay[] } | null {
  const extendOn = useExtendCurve((s) => s.on);
  const [extended, setExtended] = useState<{ of: GlobalFitRun; overlays: FitOverlay[] } | null>(null);
  useEffect(() => {
    if (!extendOn || !result || stale) return setExtended(null);
    let live = true;
    void (async () => {
      const out: FitOverlay[] = [];
      for (const [i, own] of result.overlays.entries()) {
        const m = modelList[i];
        const ds = datasets.find((d) => d.id === result.members[i]?.datasetId);
        const idx = m?.paramNames.map((n) => result.fit.paramNames.indexOf(n)) ?? [];
        const params = idx.map((j) => result.fit.params[i]?.[j]);
        const ok = m && ds && params.length > 0 && params.every((v) => typeof v === "number" && Number.isFinite(v));
        out.push((ok ? await extendedOverlay(ds, own, m.equation ? { equation: m.equation } : { model: m.name }, params as number[]) : null) ?? own);
      }
      if (live) setExtended({ of: result, overlays: out });
    })();
    return () => { live = false; };
  }, [extendOn, result, stale]); // eslint-disable-line react-hooks/exhaustive-deps
  return extended;
}
