// The Peaks workshop's "Fit all together" model curve on the plot.
//
// The curve is the fit's RESULT: it lives and dies with the dataset's peak table (the record the
// fit publishes), not with the panel. History snapshots the table but not the `fitOverlay` slot, so a
// subscription ties the two: an Undo of the fit (or anything that makes the table stop describing the
// curve: a manual edit, a re-fit, another method, new data) clears the curve, and a Redo that brings
// the same fit back draws it again -- the same discipline as Curve Fit's own Remove / Undo
// (store/curveFitRemove.ts). Toggling a peak's `excluded` flag does not move the curve: the fit was made
// with every peak.

import { peakTableMatchesData } from "../lib/peakTableFit";
import type { FitOverlay } from "../lib/types";
import type { PeakTable } from "../lib/peakTable";
import { useApp } from "./useApp";

/** What the curve was computed from: the fitted peaks' shapes and the background, never their flags. */
export function peakCurveSignature(table: PeakTable | undefined): string | null {
  if (!table || table.provenance.method !== "simultaneous") return null;
  return JSON.stringify([
    table.provenance.model, table.provenance.bgCoeffs,
    table.peaks.map((p) => [p.center, p.fwhm, p.height, p.eta]),
  ]);
}

let drawn: { overlay: FitOverlay; signature: string } | null = null;
let watching = false;

const describes = (id: string): boolean => {
  const ds = useApp.getState().datasets.find((d) => d.id === id);
  return !!drawn && !!ds && !ds.pending && peakCurveSignature(ds.peakTable) === drawn.signature && peakTableMatchesData(ds.peakTable!, ds);
};

function watch(): void {
  if (watching) return;
  watching = true;
  useApp.subscribe((s, prev) => {
    if (!drawn || s.datasets === prev.datasets) return;
    const id = drawn.overlay.datasetId;
    const showing = s.fitOverlay === drawn.overlay;
    if (showing && !describes(id)) s.setFitOverlay(null);
    else if (!showing && s.fitOverlay === null && describes(id)) s.setFitOverlay(drawn.overlay); // a Redo
  });
}

/** Draw `overlay` as the fit of `datasetId`'s CURRENT peak table. A no-op when that table is not the simultaneous fit. */
export function showPeakFitCurve(overlay: FitOverlay): void {
  const ds = useApp.getState().datasets.find((d) => d.id === overlay.datasetId);
  const signature = peakCurveSignature(ds?.peakTable);
  if (signature === null) return;
  drawn = { overlay, signature };
  watch();
  useApp.getState().setFitOverlay(overlay);
}
