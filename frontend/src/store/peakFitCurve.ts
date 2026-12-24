// The Peaks workshop's "Fit all together" model curve on the plot.
//
// The curve is the fit's RESULT: it lives and dies with the dataset's peak table (the record the
// fit publishes), not with the panel. History snapshots the table but not the `fitOverlay` slot, so a
// subscription ties the two: an Undo of the fit (or anything that makes the table stop describing the
// curve: a manual edit, a re-fit, another method, new data) clears the curve, and a Redo that brings
// the same fit back draws it again -- the same discipline as Curve Fit's own Remove / Undo
// (store/curveFitRemove.ts). Toggling a peak's `excluded` flag does not move the curve: the fit was made
// with every peak.

import { usePeakComponentsPref } from "./peakComponentsPref";
import { peakTableMatchesData } from "../lib/peakTableFit";
import type { FitOverlay } from "../lib/types";
import type { PeakTable } from "../lib/peakTable";
import { useApp } from "./useApp";

/** What the curve was computed from: the fitted peaks' shapes and the background, never their flags. */
export function peakCurveSignature(table: PeakTable | undefined): string | null {
  if (!table || table.provenance.method !== "simultaneous") return null;
  return JSON.stringify([
    table.provenance.model, table.provenance.bgCoeffs, table.provenance.bgCoeffsScaled ?? null,
    table.peaks.map((p) => [p.center, p.fwhm, p.height, p.eta]), table.provenance.ka2 ?? null, // the Kα2 copies are part of the curve
  ]);
}

/** `overlay`: what is on the plot (the composite, with its components while the option is on); `full`: the same with them always. */
let drawn: { overlay: FitOverlay; full: FitOverlay; signature: string } | null = null;
let watching = false;

const shown = (full: FitOverlay): FitOverlay => {
  if (usePeakComponentsPref.getState().show || !full.band) return full;
  const { band: _band, dense, ...plain } = full;
  if (!dense) return plain;
  const { edges: _edges, ...grid } = dense; // the grid loses its components' curves with them
  return { ...plain, dense: grid }; // a joint fit's band holds nothing but its components
};

const describes = (id: string): boolean => {
  const ds = useApp.getState().datasets.find((d) => d.id === id);
  return !!drawn && !!ds && !ds.pending && peakCurveSignature(ds.peakTable) === drawn.signature && peakTableMatchesData(ds.peakTable!, ds);
};

function watch(): void {
  if (watching) return;
  watching = true;
  // The option flips: the curve on the plot gains / loses its components in place (the fit is not redone).
  usePeakComponentsPref.subscribe(() => {
    const s = useApp.getState();
    if (!drawn || s.fitOverlay !== drawn.overlay) return;
    drawn = { ...drawn, overlay: shown(drawn.full) };
    s.setFitOverlay(drawn.overlay);
  });
  useApp.subscribe((s, prev) => {
    if (!drawn || s.datasets === prev.datasets) return;
    const id = drawn.overlay.datasetId;
    const showing = s.fitOverlay === drawn.overlay;
    if (showing && !describes(id)) s.setFitOverlay(null);
    else if (!showing && s.fitOverlay === null && describes(id)) s.setFitOverlay(drawn.overlay); // a Redo
  });
}

/** Draw `overlay` (its `band` holds the components; they are shown only while the option is on) as the fit of
 *  `datasetId`'s CURRENT peak table. A no-op when that table is not the simultaneous fit. */
export function showPeakFitCurve(full: FitOverlay): void {
  const overlay = shown(full);
  const ds = useApp.getState().datasets.find((d) => d.id === full.datasetId);
  const signature = peakCurveSignature(ds?.peakTable);
  if (signature === null) return;
  drawn = { overlay, full, signature };
  watch();
  useApp.getState().setFitOverlay(overlay);
}
