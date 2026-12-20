// Where an app-placed results table and the legend stand so they never meet (pure). The export's counterpart is
// calc/figure_table_legend.py, with the same order and the same constants (lib/tableLegendRule):
//   1. a place for the table clear of the legend, even if it covers more data;
//   2. else a legend the app placed moves to a spot clear of the table or shrinks (text scales, one or two columns, never under the
//      floor): the combination that covers least data wins. A legend the user placed never moves;
//   3. else the table's text drops to 0.9, then 0.8 of its size (the box with it) and 1 and 2 are tried again;
//   4. else both stay (`covers`): the table over part of the legend, and the caller says so.
// Nothing here is saved: the caller derives the result from the layer, the legend and the data, and drops it when room appears.
// Boxes are CSS px in the plot frame, `at` frame fractions.

import type { LayerAt } from "./graphLayers";
import { legendSpots } from "./legendObstacles";
import type { TablePoints } from "./tableAutoFit";
import { clearSpot, coveredBy, framePoints, legendFractions, type LegendBox } from "./tableClearOfLegend";
import { LEGEND_COLUMNS, LEGEND_SCALES, LEGEND_SPOTS, TABLE_TEXT_RATIOS } from "./tableLegendRule";

export type SpotKey = (typeof LEGEND_SPOTS)[number][1];

export interface LegendFit { scale: number; cols: number; spot: SpotKey }

export interface TableLegendPlan {
  /** Where the table stands (frame fractions); the size is scaled by `k`. */
  at: LayerAt;
  /** The table's text and box, as a share of their usual size. */
  k: number;
  /** The app-placed legend's new text scale, columns and spot; null = it stays as it is. */
  legend: LegendFit | null;
  /** Nothing made them clear: the table covers part of the legend. */
  covers: boolean;
}

export interface TableLegendInput {
  frame: { width: number; height: number };
  at: LayerAt;
  /** The legend where it stands now (frame px). */
  legend: LegendBox;
  /** Whether the app placed it (an auto legend); a user-placed one never moves. */
  auto: boolean;
  /** The legend's size (px) with its text at `scale` of its size and in `cols` columns. */
  sizeOf: (scale: number, cols: number) => { w: number; h: number };
  points?: TablePoints | null;
}

/** Room around a legend in its spot (the CSS puts it 8 px inside the frame's edges). */
const INSET = 8;

export function planTableAndLegend(input: TableLegendInput): TableLegendPlan {
  const { frame, legend, auto, sizeOf } = input;
  const pts = framePoints(input.points);
  for (const k of [1, ...TABLE_TEXT_RATIOS]) {
    const at: LayerAt = k === 1 ? input.at : [input.at[0], input.at[1], input.at[2] * k, input.at[3] * k];
    const clear = clearSpot(at, legend, frame, pts);
    if (clear) return { at: clear, k, legend: null, covers: false };
    if (!auto) continue;
    for (const scale of LEGEND_SCALES) {
      for (const cols of LEGEND_COLUMNS) {
        const { w, h } = sizeOf(scale, cols);
        if (!(Number.isFinite(w) && Number.isFinite(h))) continue; // a size that cuts a label is no candidate
        const spots = legendSpots(frame.width, frame.height, w + INSET, h + INSET) as Record<string, LegendBox>;
        let best: { cost: number; fit: LegendFit; at: LayerAt } | null = null;
        for (const [, spot] of LEGEND_SPOTS) {
          const box = spots[spot];
          const placed = box ? clearSpot(at, box, frame, pts) : null;
          if (!box || !placed) continue;
          const lf = legendFractions(box, frame);
          const cost = coveredBy(pts, placed[0], placed[1], placed[2], placed[3]) + coveredBy(pts, lf.x0, lf.y0, lf.x1 - lf.x0, lf.y1 - lf.y0);
          if (!best || cost < best.cost) best = { cost, fit: { scale, cols, spot }, at: placed };
        }
        if (best) return { at: best.at, k, legend: best.fit, covers: false };
      }
    }
  }
  return { at: input.at, k: 1, legend: null, covers: true };
}
