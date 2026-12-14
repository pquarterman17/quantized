// Bars from zero at each X, as a uPlot path builder (`SeriesStyle.bars` —
// an Origin column / bar graph restored on the XY stage). Hand-rolled with
// uPlot's PUBLIC pixel mapping (`u.valToPos`) and a type-only uPlot import,
// like `uplotPaths.STEPPED_MID_PATHS`, so `uplotSeries` can use it without
// the uPlot runtime. The bar width is 60% of the smallest gap between
// neighbouring X positions (a lone point gets 12 px); the export draws the
// same rule (`calc/figure_bars.py`). A null X or Y draws no bar. On a
// plot turned for horizontal bars (`uplotOrient`, the x scale's `ori` 1)
// the X position runs down the canvas and the bar along it.
import type uPlot from "uplot";

import { shown, stackBase } from "./uplotStack";

export const BAR_FRACTION = 0.6;

/** The canvas-px rectangles [left, top, width, height] each bar series drew last: the auto legend
 *  (`lib/legendAutoPlace`) counts a bar as occupied, not only the point at its top. */
export const barBoxes = new WeakMap<uPlot, Map<number, number[][]>>();

/** Remember the rectangles a bar builder drew for series `seriesIdx` (every bar builder calls this: the legend's free-corner
 *  search and a click on a bar read them). */
export function recordBars(u: uPlot, seriesIdx: number, boxes: number[][]): void {
  const mine = barBoxes.get(u) ?? new Map<number, number[][]>();
  barBoxes.set(u, mine.set(seriesIdx, boxes));
}

/** Bars from zero, or, for a stacked series, from the running total of the
 *  stacked data columns `below` it (`lib/uplotStack.ts`) to that total plus
 *  the series' own value. A floating column's high series passes `from`, the
 *  data column of its low series: each bar spans that value to its own. */
export const barPaths = (below: readonly number[], from?: number, signed = false): uPlot.Series.PathBuilder => (u, seriesIdx, idx0, idx1) => {
  const xs = u.data[0];
  const ys = u.data[seriesIdx];
  const scale = u.series[seriesIdx].scale ?? "y";
  const px: number[] = [];
  for (let i = idx0; i <= idx1; i++) {
    const x = xs[i];
    if (x != null) px.push(u.valToPos(x, "x", true));
  }
  px.sort((a, b) => a - b);
  let gap = Infinity;
  for (let k = 1; k < px.length; k++) if (px[k] > px[k - 1]) gap = Math.min(gap, px[k] - px[k - 1]);
  const width = Number.isFinite(gap) ? gap * ((u.series[seriesIdx] as { qzBarWidth?: number }).qzBarWidth ?? BAR_FRACTION) : 12;
  const turned = u.scales?.x?.ori === 1;
  const stacked = shown(u, below); // a curve hidden from the legend leaves the stack
  const path = new Path2D();
  const boxes: number[][] = [];
  for (let i = idx0; i <= idx1; i++) {
    const x = xs[i];
    const y = ys[i];
    if (x == null || y == null) continue;
    const at = u.valToPos(x, "x", true);
    const low = from ? u.data[from]?.[i] : 0;
    if (low == null || !Number.isFinite(low)) continue; // a floating bar needs both ends
    const under = from ? low : stacked.length ? stackBase(u.data as never, stacked, i, signed ? y : undefined) : 0;
    const base = u.valToPos(under, scale, true);
    const end = u.valToPos(from ? y : under + y, scale, true);
    const [lo, len] = [Math.min(end, base), Math.abs(base - end)];
    const r = turned ? [lo, at - width / 2, len, width] : [at - width / 2, lo, width, len];
    path.rect(r[0], r[1], r[2], r[3]);
    boxes.push(r);
  }
  recordBars(u, seriesIdx, boxes);
  return { stroke: path, fill: path };
};

export const BAR_PATHS = barPaths([]);

/** The low series of a floating column draws nothing: the high series' bar spans it. */
export const FLOAT_LOW_PATHS: uPlot.Series.PathBuilder = () => ({ stroke: new Path2D(), fill: new Path2D() });
