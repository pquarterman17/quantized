// An app-placed results table drawn inside the plot never covers a legend: where a legend the USER placed stands the table gives way
// (a hand-placed legend never moves), and lib/tableLegendFit moves or shrinks an auto legend before the table's text shrinks. The
// export's counterpart is calc/figure_table_legend.py: the place clear of the legend that covers the least data, even if it covers
// more than the first choice. Boxes are CSS px in the plot frame; `at` is frame fractions. Nothing is saved: derived each time from
// the layer, the legend's box and the data. Pure.

import type { LayerAt } from "./graphLayers";
import type { TablePoints } from "./tableAutoFit";

export interface LegendBox { x0: number; y0: number; x1: number; y1: number }

const PAD_PX = 4;
const STEPS = 24;
const MARGIN = 0.012;

const overlaps = (a: LegendBox, b: LegendBox): boolean => a.x0 < b.x1 && a.x1 > b.x0 && a.y0 < b.y1 && a.y1 > b.y0;

type Pt = readonly [number, number];

/** The data in frame fractions (the axes pad the data box 5 % each way), y down: what a place covers is what it costs. */
export function framePoints(points?: TablePoints | null): Pt[] {
  const pts: Pt[] = [];
  if (!points || points.x.length === 0) return pts;
  if (points.frame) return points.x.map((x, i) => [x, points.y[i]!] as const);
  const xs = points.x.filter(Number.isFinite), ys = points.y.filter(Number.isFinite);
  if (xs.length === 0 || ys.length === 0) return pts;
  const x0 = Math.min(...xs), y0 = Math.min(...ys);
  const sx = Math.max(...xs) - x0 || 1, sy = Math.max(...ys) - y0 || 1;
  for (let i = 0; i < Math.min(points.x.length, points.y.length); i++) pts.push([0.05 + 0.9 * (points.x[i]! - x0) / sx, 0.05 + 0.9 * (1 - (points.y[i]! - y0) / sy)]);
  return pts;
}

/** How many of `pts` a box of frame fractions covers. */
export function coveredBy(pts: readonly Pt[], l: number, t: number, w: number, h: number): number {
  return pts.filter(([u, v]) => u >= l - MARGIN && u <= l + w + MARGIN && v >= t - MARGIN && v <= t + h + MARGIN).length;
}

/** The legend box as frame fractions (a box of `LegendBox` px in a frame). */
export const legendFractions = (b: LegendBox, frame: { width: number; height: number }): LegendBox => ({ x0: b.x0 / frame.width, y0: b.y0 / frame.height, x1: b.x1 / frame.width, y1: b.y1 / frame.height });

/** `at` itself when it is clear of `legend`, else the nearest place of the cheapest data cover that is, else null (no place is clear). */
export function clearSpot(at: LayerAt, legend: LegendBox, frame: { width: number; height: number }, pts: readonly Pt[]): LayerAt | null {
  const [, , w, h] = at;
  if (!(frame.width > 0 && frame.height > 0) || w >= 1 || h >= 1) return at;
  const box = (l: number, t: number): LegendBox => ({ x0: l * frame.width - PAD_PX, y0: t * frame.height - PAD_PX, x1: (l + w) * frame.width + PAD_PX, y1: (t + h) * frame.height + PAD_PX });
  if (!overlaps(box(at[0], at[1]), legend)) return at;
  let best: [number, number] | null = null;
  let key: [number, number] = [Infinity, Infinity];
  for (let i = 0; i <= STEPS; i++) {
    for (let j = 0; j <= STEPS; j++) {
      const l = 0.02 + Math.max(1 - w - 0.04, 0) * i / STEPS;
      const t = 0.02 + Math.max(1 - h - 0.04, 0) * j / STEPS;
      if (overlaps(box(l, t), legend)) continue;
      const k: [number, number] = [coveredBy(pts, l, t, w, h), (l - at[0]) ** 2 + (t - at[1]) ** 2];
      if (k[0] < key[0] || (k[0] === key[0] && k[1] < key[1])) { best = [l, t]; key = k; }
    }
  }
  return best ? [best[0], best[1], w, h] : null;
}

/** `at` moved to a place clear of a legend the user placed, or `at` itself when it is clear or no place is. */
export function clearOfLegend(at: LayerAt, legend: LegendBox, frame: { width: number; height: number }, points?: TablePoints | null): LayerAt {
  return clearSpot(at, legend, frame, framePoints(points)) ?? at;
}
