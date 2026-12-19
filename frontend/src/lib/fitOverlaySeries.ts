// The series a fit overlay adds to a drawn payload (lib/plotdata.withFitOverlay): the curve, then each band edge / peak
// component, all on `ax` -- the axis of the curve that was fitted (lib/overlayAxis.ts).

import type { OverlayAxis } from "./overlayAxis";
import type { PlotSeriesSpec } from "./plotdata";
import type { FitOverlay } from "./fitTypes";

/** `edges` is how many of `overlay.band` the payload carries (all of them, or none). */
export function fitOverlaySeries(overlay: FitOverlay, edges: number, ax: OverlayAxis): PlotSeriesSpec[] {
  const dense = (edge: number) => (overlay.dense ? { dense: { of: overlay.dense, edge } } : {});
  return [
    { label: "fit", unit: "", overlay: true, ...ax, ...(overlay.curveFit ? { fit: true } : {}), ...(overlay.name ? { legend: overlay.name } : {}), ...dense(-1) },
    ...Array.from({ length: edges }, (_, k): PlotSeriesSpec => {
      const e = overlay.band![k]!;
      // legend: undefined = the label, as an absent key
      return { label: e.label, unit: "", ...(e.part ? { overlay: true, part: k + 1, partBase: e.part === "base" } : { band: k + 1 }), ...ax, legend: e.legend, ...dense(k) };
    }),
  ];
}
