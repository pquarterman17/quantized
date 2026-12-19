// An app-placed results table drawn inside the plot never covers a legend the USER placed (a hand-placed legend never moves, so the
// table gives way; an auto legend moves off the table itself, lib/legendAutoPlace). The export's counterpart is
// calc/figure_table_legend.py: the place clear of the legend that covers the least data, even if it covers more than the first
// choice. When no place is clear the table stays where it was (the export says so in a warning). Boxes are CSS px in the plot frame.
// Nothing is saved: derived each time from the layer, the legend's box and the data. Pure.

import type { LayerAt } from "./graphLayers";
import type { TablePoints } from "./tableAutoFit";

export interface LegendBox { x0: number; y0: number; x1: number; y1: number }

const PAD_PX = 4;
const STEPS = 24;
const MARGIN = 0.012;

const overlaps = (a: LegendBox, b: LegendBox): boolean => a.x0 < b.x1 && a.x1 > b.x0 && a.y0 < b.y1 && a.y1 > b.y0;

/** `at` (frame fractions) moved to the nearest cheapest place clear of `legend`, or `at` itself when it is already clear or no place is. */
export function clearOfLegend(at: LayerAt, legend: LegendBox, frame: { width: number; height: number }, points?: TablePoints | null): LayerAt {
  const [, , w, h] = at;
  if (!(frame.width > 0 && frame.height > 0) || w >= 1 || h >= 1) return at;
  const box = (l: number, t: number): LegendBox => ({ x0: l * frame.width - PAD_PX, y0: t * frame.height - PAD_PX, x1: (l + w) * frame.width + PAD_PX, y1: (t + h) * frame.height + PAD_PX });
  if (!overlaps(box(at[0], at[1]), legend)) return at;
  // The data in frame fractions (the axes pad the data box 5 % each way), y down: what a place covers is what it costs.
  const pts: (readonly [number, number])[] = [];
  if (points && points.x.length > 0) {
    const xs = points.x.filter(Number.isFinite), ys = points.y.filter(Number.isFinite);
    const x0 = Math.min(...xs), y0 = Math.min(...ys);
    const sx = Math.max(...xs) - x0 || 1, sy = Math.max(...ys) - y0 || 1;
    for (let i = 0; i < Math.min(points.x.length, points.y.length); i++) pts.push([0.05 + 0.9 * (points.x[i]! - x0) / sx, 0.05 + 0.9 * (1 - (points.y[i]! - y0) / sy)]);
  }
  const covered = (l: number, t: number): number => pts.filter(([u, v]) => u >= l - MARGIN && u <= l + w + MARGIN && v >= t - MARGIN && v <= t + h + MARGIN).length;
  let best: [number, number] | null = null;
  let key: [number, number] = [Infinity, Infinity];
  for (let i = 0; i <= STEPS; i++) {
    for (let j = 0; j <= STEPS; j++) {
      const l = 0.02 + Math.max(1 - w - 0.04, 0) * i / STEPS;
      const t = 0.02 + Math.max(1 - h - 0.04, 0) * j / STEPS;
      if (overlaps(box(l, t), legend)) continue;
      const k: [number, number] = [covered(l, t), (l - at[0]) ** 2 + (t - at[1]) ** 2];
      if (k[0] < key[0] || (k[0] === key[0] && k[1] < key[1])) { best = [l, t]; key = k; }
    }
  }
  return best ? [best[0], best[1], w, h] : at;
}
