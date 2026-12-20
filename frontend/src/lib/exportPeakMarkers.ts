// The peak marker dots on an exported figure: an option, off by default
// (owner decision 2026-12-20). Before it, the dots rode along only while the
// Peaks window was open (closing it clears `peakOverlay`), so one plot
// exported two ways. Now Preferences > Export and the Export dialog decide,
// and the markers no longer depend on the window: without its overlay they are
// placed on the fitted curve still on the plot, from the saved peak table.
//
// Fail closed: the saved peaks are used only when the curve on the plot is
// their own joint fit (same dataset, same name). Peaks fitted one by one leave
// no curve to say which X and Y they belong to, so they need the window open.

import { peakFitName } from "./peakComposite";
import { peakOverlayEmpty } from "./peakOverlayEmpty";
import { includedPeaks } from "./peakTableFit";
import type { Dataset, FitOverlay, PeakOverlay } from "./types";

/** The markers a figure of `ds` can carry, or null when there are none. */
export function exportPeakOverlay(
  ds: Dataset,
  overlays: { peakOverlay: PeakOverlay | null; fitOverlay: FitOverlay | null },
): PeakOverlay | null {
  const { peakOverlay: live, fitOverlay: fit } = overlays;
  if (live?.datasetId === ds.id && !peakOverlayEmpty(live)) return live; // what the screen shows
  const table = ds.peakTable;
  if (!table || !fit?.curveFit || !fit.binding || fit.datasetId !== ds.id) return null;
  if (table.provenance.method !== "simultaneous" || fit.name !== peakFitName(table.provenance.model, table.peaks.length)) return null;
  const { xKey } = fit.binding;
  const x = ds.data.time.map((t, i) => (xKey === null ? t : ds.data.values[i]?.[xKey]) ?? Number.NaN);
  const y: (number | null)[] = new Array(x.length).fill(null);
  for (const p of includedPeaks(table)) {
    let best = -1;
    for (let i = 0; i < x.length; i++) {
      const on = fit.y[i];
      if (on == null || !Number.isFinite(on) || !Number.isFinite(x[i])) continue;
      if (best < 0 || Math.abs(x[i]! - p.center) < Math.abs(x[best]! - p.center)) best = i;
    }
    if (best >= 0) y[best] = fit.y[best]!;
  }
  const out = { datasetId: ds.id, binding: fit.binding, y };
  return peakOverlayEmpty(out) ? null : out;
}
