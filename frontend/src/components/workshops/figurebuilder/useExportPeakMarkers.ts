// "Peak markers" in the export window (lib/exportPeakMarkers.ts): the dots the
// screen shows on this figure's sheet now, and whether the figure has any peaks
// to mark (the box is shown only then). The choice itself is the remembered
// Preferences > Export setting; `key` changes with it, so the preview redraws.

import { useMemo } from "react";

import { exportPeakOverlay } from "../../../lib/exportPeakMarkers";
import { exportPrefsSlot } from "../../../lib/exportPrefs";
import type { FigureDocument } from "../../../lib/figureDocument";
import { fitFromDocument } from "../../../lib/figureOverlays";
import type { Dataset, PeakOverlay } from "../../../lib/types";
import { useApp } from "../../../store/useApp";

export function useExportPeakMarkers(doc: FigureDocument | null, ds: Dataset | null): { on: boolean; live: PeakOverlay | null; has: boolean } {
  const on = exportPrefsSlot.use().peakMarkers;
  const overlay = useApp((s) => s.peakOverlay);
  const stale = useApp((s) => !!ds && s.staleFits.includes(ds.id));
  const live = doc?.data.mode === "live" && ds && overlay?.datasetId === ds.id ? overlay : null;
  const has = useMemo(
    () => !!ds && doc?.data.mode === "live" && exportPeakOverlay(ds, { peakOverlay: live, fitOverlay: stale ? null : fitFromDocument(doc.overlays, ds) }) !== null,
    [doc, ds, live, stale],
  );
  return { on, live, has };
}
