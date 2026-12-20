// Where an APP-PLACED results table (a table layer with `auto`) is DRAWN on a plot of a given size, as `at` fractions of the plot
// frame. The layer keeps the share it was added with, but its text is a fixed 9 px: on a narrower plot the same share is too
// small for its cells (values cut off) and, grown to fit, would sit on data. So the drawn box is the larger of the stored share
// and what its text needs, and when it had to grow it is re-placed on the emptiest spot (`fitTableAt`). A table the user moved
// has no `auto` and never comes here. The file does the same at its own size (calc/figure_table_fit.py). Pure.

import { coversInk, fitTableAt, frameTableSpot } from "./fitLabelPlace";
import { tableSizeFor } from "./fitTableSize";
import type { LayerAt } from "./graphLayers";

/** Points of the plotted curves, for keeping the table off them: data units, or with `frame` (the plot frame's size in px) fractions of
 *  that frame, y down (lib/plotInk: where the curves are drawn, whatever the axes). */
export interface TablePoints {
  x: readonly number[];
  y: readonly number[];
  frame?: { w: number; h: number };
}

const EPS = 1e-6;

/** The box an auto table is drawn in on a plot frame of `frame` px: `at` itself while its text fits and (with the drawn curves known,
 *  `points.frame`) nothing is under it, else the grown box on the
 *  emptiest spot (never partly outside the frame). */
export function autoTableAt(
  at: LayerAt, rows: readonly (readonly string[])[], frame: { width: number; height: number }, points?: TablePoints | null,
  /** Inset graphs and images over the plot (frame fractions [left, top, width, height]): the table keeps off them, like text. */
  obstacles: readonly LayerAt[] = [],
): LayerAt {
  const base = autoTableBase(at, rows, frame, points);
  if (obstacles.length === 0 || !onAny(base, obstacles)) return base;
  const taken = obstacles.map(([l, t, w, h]) => [l, t, l + w, t + h] as const);
  const placed = !points || points.x.length === 0 ? null
    : points.frame ? frameTableSpot(points, [base[2], base[3]], taken).at
      : fitTableAt(points.x, points.y, [base[2], base[3]], [], undefined, taken);
  return placed && !onAny(placed, obstacles) ? placed : base;
}

const onAny = (a: LayerAt, boxes: readonly LayerAt[]): boolean =>
  boxes.some((b) => a[0] < b[0] + b[2] - EPS && a[0] + a[2] > b[0] + EPS && a[1] < b[1] + b[3] - EPS && a[1] + a[3] > b[1] + EPS);

function autoTableBase(at: LayerAt, rows: readonly (readonly string[])[], frame: { width: number; height: number }, points?: TablePoints | null): LayerAt {
  if (!(frame.width > 0 && frame.height > 0) || rows.length === 0) return at;
  const [need_w, need_h] = tableSizeFor(rows, { w: frame.width, h: frame.height });
  const w = Math.max(at[2], need_w);
  const h = Math.max(at[3], need_h);
  if (w <= at[2] + EPS && h <= at[3] + EPS) return points?.frame && coversInk(points, at) ? frameTableSpot(points, [w, h]).at : at;
  const left = Math.min(Math.max(at[0], 0), 1 - w);
  const top = Math.min(Math.max(at[1], 0), 1 - h);
  const placed = !points || points.x.length === 0 ? null : points.frame ? frameTableSpot(points, [w, h]).at : fitTableAt(points.x, points.y, [w, h], []);
  return placed ?? [Math.max(left, 0), Math.max(top, 0), w, h];
}
