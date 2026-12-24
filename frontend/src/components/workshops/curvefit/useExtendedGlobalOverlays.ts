// Curve Fit — Global fit: "Extend the curve across all the data" (the Fit range section). Each series' curve
// evaluated on every analysis row of its worksheet, from its own model and fitted parameters.

import { useEffect, useEffectEvent, useRef, useState } from "react";

import type { Dataset, FitOverlay } from "../../../lib/types";
import { globalFitRecordInputs } from "./globalFitRecord";
import { publishFitRecords } from "./publishFitRecord";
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
  const recordedExtended = useRef<GlobalFitRun | null>(null);
  // The durable record names a curve only when its rows hash to the record's digest (lib/fitCurveRecord.ts), so it follows
  // the curve that is DRAWN: the extended rows while extended, the fitted rows again when the toggle goes off.
  const record = (overlays: readonly FitOverlay[], of: GlobalFitRun) => {
    const members = of.members.map((m) => datasets.find((d) => d.id === m.datasetId));
    if (members.every((d): d is Dataset => !!d)) publishFitRecords(globalFitRecordInputs(overlays, members, modelList, of.fit));
  };
  // Re-run for the toggle, a new fit or staleness only: publishing the record writes `datasets`.
  const sync = useEffectEvent(() => {
    if (!extendOn || !result || stale) {
      // Only the toggle going off for the SAME result puts the fitted rows back: a newer fit (or a stale one) has published its own.
      if (!extendOn && result && recordedExtended.current === result) record(result.overlays, result);
      recordedExtended.current = null;
      return setExtended(null);
    }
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
      if (!live) return;
      recordedExtended.current = result;
      record(out, result);
      setExtended({ of: result, overlays: out });
    })();
    return () => { live = false; };
  });
  useEffect(() => sync(), [extendOn, result, stale]);
  return extended;
}
