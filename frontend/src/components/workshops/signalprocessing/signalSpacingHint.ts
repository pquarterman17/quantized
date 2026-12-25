// "X spacing is not uniform" after rows were LEFT OUT: the backend only sees the rows it was sent, so it cannot say that the gap
// is the user's own excluded row. When the whole worksheet's X is evenly spaced and the rows left out are what opened the gap, the
// message says so and names both ways out; when the sheet is irregular on its own, the message is left as the backend wrote it.

import { fftEvenGrid } from "../../../lib/gadgetFftColumn";
import { droppedRows } from "../../../lib/rowstate";
import type { Dataset } from "../../../lib/types";

/** The backend's own test (`calc/spectral_grid.uniform_grid`): every step within 1e-3 (relative) of the median step, or every
 *  row within a fifth of a step of the even grid (`fftEvenGrid`, the same rule as the plot's FFT gadget). */
export function evenlySpaced(x: readonly number[]): boolean {
  const xs = x.filter((v) => Number.isFinite(v));
  if (xs.length < 3) return true;
  const dx = xs.slice(1).map((v, i) => Math.abs(v - xs[i]!));
  const sorted = [...dx].sort((a, b) => a - b);
  const mid = sorted.length >> 1;
  const median = sorted.length % 2 ? sorted[mid]! : (sorted[mid - 1]! + sorted[mid]!) / 2;
  const tol = Math.max(median * 1e-9, 1e-15);
  return dx.every((d) => Math.abs(d - median) <= tol + 1e-3 * median) || fftEvenGrid(xs[0]! <= xs.at(-1)! ? xs : xs.map((v) => -v)) !== null;
}

/** The preview error, explained when rows left out are the cause. `useAllRows`: the run already reads every row.
 *  `ways` words the options the tool offers: its resample checkbox, and whether it has a "Use excluded/filtered rows" one
 *  (the Spectrogram has not: it always reads the analysis view). */
export function spacingErrorWithCause(
  error: string | null, ds: Dataset | null, useAllRows: boolean,
  ways: { resampleLabel: string; offersAllRows: boolean } = { resampleLabel: "Resample an irregular monotonic X grid", offersAllRows: true },
): string | null {
  if (!error || !ds || useAllRows || !/X spacing is not uniform/.test(error)) return error;
  const left = droppedRows(ds).size;
  if (left === 0 || !evenlySpaced(ds.data.time)) return error;
  const plural = left === 1 ? "" : "s";
  return `${error}. ${left} excluded or filtered-out row${plural} ${left === 1 ? "is" : "are"} left out of this run, and that opens the gap in X (the worksheet itself is evenly spaced). Tick "${ways.resampleLabel}" (the gap is interpolated)${ways.offersAllRows ? ' or tick "Use excluded/filtered rows" (the row is read and the spacing is even again).' : ", or un-exclude the row."}`;
}
