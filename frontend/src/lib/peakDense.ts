// The joint peak fit's smooth curve (lib/fitDense.ts): the composite and its components evaluated on the dense grid by the
// SAME browser evaluator the row-aligned curve uses (lib/peakComposite.ts, golden-tested against `calc/peak_multifit`),
// so the grid and the rows can never disagree. Synchronous. Pure lib.

import { denseFrom, denseGrid } from "./fitDense";
import type { DenseFit, FitOverlay } from "./fitTypes";
import { compositeCurve, type Background, type CompositePeak, type Ka2 } from "./peakComposite";
import { peakComponents, peakParts } from "./peakComponents";

/** `overlay` (the composite over `rowX`, its components in `band`) with its dense curve; itself when it keeps its rows. */
export function withDensePeaks(
  overlay: FitOverlay, rowX: readonly (number | null)[], model: string, peaks: readonly CompositePeak[], bg: Background,
  range: { lo: number; hi: number }, ka: Ka2 | null,
): FitOverlay {
  const grid = denseGrid(rowX, overlay.y);
  if (!grid) return overlay;
  const parts = overlay.band;
  const edges = parts ? peakParts(peakComponents(model, peaks, bg, grid, range, ka), () => true).map((e) => e.y) : undefined;
  const dense: DenseFit | null = denseFrom(rowX, overlay.y, parts, grid, { y: compositeCurve(model, peaks, bg, grid, range, ka), ...(edges ? { edges } : {}) });
  return dense ? { ...overlay, dense } : overlay;
}
