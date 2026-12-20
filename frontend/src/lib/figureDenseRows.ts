// The figure export's half of the smooth fit curve (lib/fitDense.ts). The request's dataset is one table of rows with a
// shared X, so the dense curve rides as MORE ROWS appended after the data's: each carries a grid X and the fit's (and
// its band / component curves') value in its own column, and is blank in every other column, while the fit's columns
// are blank on the data rows. The renderer then draws the curve through those rows exactly as the canvas draws the
// grid (one polyline per run, broken where the rows are), on whatever axes, scales, breaks and Y2 the figure has, with
// no new request field. A blank row separates runs. Imported only by lib/figureSpecOverlays. Pure lib.

import { placeDenseOverlay, type DenseCurve } from "./fitDense";
import type { FitOverlay } from "./fitTypes";
import { droppedRows } from "./rowstate";
import type { Dataset } from "./types";

/** The dense curves of `placed` (`-1` = its fit, k = its band entry k) on the dataset rows the export holds, or null when the
 *  figure keeps the rows: no grid, a plot column that is not the grid's, or an edge count that disagrees. `y`: the placed
 *  overlay's own columns (before any decade offset: the caller applies the same affine to the grid). */
export function exportDenseCurves(placed: FitOverlay | null | undefined, ds: Dataset, xKey: number | null, edges: number): Map<number, DenseCurve> | null {
  const d = placed?.dense;
  if (!placed || !d || (d.edges?.length ?? 0) !== edges || placed.y.length !== ds.data.time.length) return null;
  const x = xKey === null ? ds.data.time : ds.data.values.map((r) => r[xKey] as number);
  // The curve goes on across an excluded or filtered-out row, as on the canvas (lib/plotOverlayAppend: `undefined` is no gap).
  const dropped = droppedRows(ds);
  const bridged = (col: readonly (number | null)[]) => (dropped.size ? col.map((v, r) => (dropped.has(r) ? undefined : v)) : col);
  return placeDenseOverlay(d, edges, (k) => bridged(k < 0 ? placed.y : placed.band![k]!.y), x);
}

/** The appended rows: `cols` is the value columns of the request after the overlays were added (`width` data columns, then one
 *  per overlay series), `curves[i]` the dense curve of overlay column `width + i` (undefined = blank in these rows),
 *  `aff[i]` its decade-offset affine. `xKey`: the X column (null = the time column). */
export function denseRows(
  width: number, curves: readonly (DenseCurve | undefined)[], aff: readonly [number, number][], xKey: number | null, head: DenseCurve,
): { time: number[]; values: number[][] } {
  const time: number[] = [];
  const values: number[][] = [];
  const blank = () => new Array<number>(width + curves.length).fill(Number.NaN);
  const push = (x: number, fill: (row: number[]) => void) => {
    const row = blank();
    if (xKey !== null) row[xKey] = x;
    fill(row);
    time.push(x);
    values.push(row);
  };
  for (const [from, to] of head.runs) {
    for (let j = from; j < to; j++) {
      push(head.x[j]!, (row) => curves.forEach((c, i) => {
        const v = c?.y[j];
        if (typeof v === "number" && Number.isFinite(v)) row[width + i] = v * aff[i]![0] + aff[i]![1];
      }));
    }
    push(head.x[to - 1]!, () => undefined); // the run ends: a row with no value breaks the line
  }
  return { time, values };
}
