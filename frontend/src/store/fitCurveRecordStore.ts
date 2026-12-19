// Store side of the fit-curve record (lib/fitCurveRecord.ts): write it when an ODE / convolution / piecewise / global fit
// runs, and use it on reopen to name the saved curve and draw it smooth again. Lazy: only the fit workshops and the reopen
// path (store/windowOverlays.smoothSeeded) import it.

import { convolutionGrid, odeGrid } from "../lib/api/fitModels";
import { denseMatchesRows, type DenseValues } from "../lib/fitDense";
import { withDenseGrid, withDenseModel } from "../lib/fitDenseModel";
import { fitCurveResult, readFitCurveRecord, curveDigest, type FitCurveRecordInput } from "../lib/fitCurveRecord";
import { heldFitRecords } from "../lib/unlistedFitRecords";
import { fitOverlayName } from "../lib/fitOverlayStyle";
import type { Dataset, FitOverlay } from "../lib/types";
import { useApp } from "./useApp";

/** Write (or replace) the record of the fit that now draws on (`dataset`, `yKey`). Not an undo step: it is a catalog entry
 *  about the curve, and the curve's own overlay is already the thing history tracks. */
export function publishFitCurveRecord(input: FitCurveRecordInput): void {
  const result = fitCurveResult(input);
  useApp.setState((s) => ({
    analysisResults: [...s.analysisResults.filter((r) => r.id !== result.id), result],
  }));
}

const rowXOf = (ds: Dataset, xKey: number | null): (number | null)[] =>
  xKey === null ? ds.data.time : ds.data.values.map((r) => r[xKey] ?? null);

/** `fit` (a curve seeded from a saved figure: rows only, unnamed) named from its record and drawn smooth again, or null when
 *  no record belongs to these exact rows. A curve whose grid cannot be evaluated (offline, an unknown model) is still
 *  named, and keeps its rows. */
export async function restoreRecordedCurve(fit: FitOverlay, ds: Dataset): Promise<FitOverlay | null> {
  const digest = curveDigest(fit.y);
  const rec = readFitCurveRecord([...useApp.getState().analysisResults, ...heldFitRecords()], ds.id, fit.binding.yKey, digest);
  if (!rec || rec.digest !== digest) return null;
  // The curve keeps the look it was saved with (Quick Fit's is the plain one, every other fit's is the curve-fit look).
  const named: FitOverlay = { ...fit, name: fitOverlayName(rec.label) };
  const rowX = rowXOf(ds, fit.binding.xKey);
  const fitted: number[] = [];
  const fittedRows: number[] = [];
  rowX.forEach((x, i) => {
    if (typeof x === "number" && Number.isFinite(x) && typeof fit.y[i] === "number" && Number.isFinite(fit.y[i])) { fitted.push(x); fittedRows.push(i); }
  });
  const r = rec.recipe;
  try {
    let next: FitOverlay = named;
    if (r.kind === "model") {
      next = await withDenseModel(named, rowX, { ...(r.model ? { model: r.model } : { equation: r.equation }), params: r.params });
    } else if (r.kind === "ode") {
      next = await withDenseGrid(named, rowX, async (grid): Promise<DenseValues | null> =>
        ({ y: (await odeGrid({ x: fitted, model: r.model, params: r.params, grid, ...(r.observe ? { observe: r.observe } : {}) })).yFit }));
    } else if (r.kind === "convolution") {
      const col = r.resCol;
      const resolution = col === null ? null : fittedRows.map((i) => ds.data.values[i]?.[col] ?? Number.NaN);
      if (resolution && !resolution.every(Number.isFinite)) return named;
      next = await withDenseGrid(named, rowX, async (grid): Promise<DenseValues | null> => ({
        y: (await convolutionGrid({
          x: fitted, model: r.model, params: r.params, grid,
          ...(resolution ? { resolution } : r.sigma !== null ? { sigma: r.sigma } : {}),
        })).yFit,
      }));
    }
    return next.dense && !denseMatchesRows(next.dense) ? named : next;
  } catch {
    return named;
  }
}
