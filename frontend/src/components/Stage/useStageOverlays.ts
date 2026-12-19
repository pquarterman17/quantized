// The focused Stage's four analysis-overlay reads (fit, peak, baseline,
// derivative), moved out of PlotStage.tsx (its component ceiling) as one
// cohesive group when the colour gradient added a line there (gap audit 4),
// plus the Curve Fit's initial-guess preview, folded onto the drawn payload.

import { useCallback, useEffect, useMemo, useState } from "react";

import { useFitPreviewCurve } from "../../lib/fitPreviewSlot";
import type { PlotPayload } from "../../lib/plotdata";
import { useRangeEdges } from "../../store/rangeEdges";
import { useApp } from "../../store/useApp";

/** The overlays `usePlotPayload` splices onto the focused plot: fit, peak,
 *  baseline, derivative (a tuple, so the eager bundle carries no key names). */
export function useStageOverlays() {
  return [
    useApp((s) => s.fitOverlay),
    useApp((s) => s.peakOverlay),
    useApp((s) => s.baselineOverlay),
    useApp((s) => s.derivOverlay),
  ] as const;
}

/** `payload` plus the Curve Fit's initial-guess preview (lib/fitPreviewSlot.ts)
 *  when one is up for this dataset and X channel (and no waterfall / decade offset
 *  shifts the drawn data). Display only: it is not in the store, so no save,
 *  undo or vector export sees it. */
export function useFitPreviewPayload(payload: PlotPayload | null, datasetId: string | null, channels?: readonly number[]): PlotPayload | null {
  const curve = useFitPreviewCurve();
  const xKey = useApp((s) => s.xKey);
  const waterfall = useApp((s) => s.waterfall);
  const styles = useApp((s) => s.seriesStyles);
  // The composer is a chunk of its own (bundle diet, pass 46): nothing is drawn until a preview
  // is up, and the Curve Fit panel that sets one has loaded the same module already.
  const [mod, setMod] = useState(fitPreviewMod);
  useEffect(() => {
    if (curve && !mod) void loadFitPreview().then(setMod, () => {});
  }, [curve, mod]);
  return useMemo(
    () => (mod && curve ? mod.withFitPreview(payload, curve, { datasetId, xKey, shifted: mod.previewShifted(waterfall, styles), channels }) : payload),
    [mod, payload, curve, datasetId, xKey, waterfall, styles, channels],
  );
}

let fitPreviewMod: typeof import("../../lib/fitPreviewCurve") | undefined;
const loadFitPreview = () => import("../../lib/fitPreviewCurve").then((m) => (fitPreviewMod = m));

/** The reference lines the plot draws: the user's own, plus the two range edge lines of the FOCUSED
 *  analysis window while it is open on this dataset (store/rangeEdges). Screen only, never in the store. */
export function useDrawnRefLines<T extends { id: string }>(own: T[], datasetId: string | null | undefined): T[] {
  const edges = useRangeEdges((s) => {
    const e = s.focused ? s.byTool[s.focused] : undefined;
    return e && e.datasetId === datasetId ? e.lines : null;
  });
  return useMemo(() => (edges?.length ? [...own, ...(edges as unknown as T[])] : own), [own, edges]);
}

/** A reference line's drag commit: a range edge goes to the range section's own handler (store/rangeEdges.moveEdge),
 *  every other line to the document's `updateRefLine` (one undo entry). */
export function useRefLineMove(): (id: string, value: number) => void {
  const update = useApp((s) => s.updateRefLine);
  return useCallback((id, value) => { if (!useRangeEdges.getState().moveEdge?.(id, value)) update(id, value); }, [update]);
}
