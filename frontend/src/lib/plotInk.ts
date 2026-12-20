// Where the curves of a live plot really are, as fractions of its frame (x right, y DOWN): what an app-placed results table must keep
// off (lib/fitLabelPlace, lib/tableClearOfLegend). Read through the plot's own scales, so a log axis, a right-hand axis and a zoom are
// right by construction; a line is filled in between its points, so a steep join between two far-apart points counts, and a narrow
// peak of a long curve is never skipped. The export reads its figure the same way (calc/figure_point_hits.py `ink_samples`).
// Samples are snapped to a small grid and counted once, so a curve of a million points costs no more places than the frame has.

import type uPlot from "uplot";

import type { TablePoints } from "./tableAutoFit";

/** The sampling grid, px. */
const CELL = 4;

interface Dense { x: ArrayLike<number>; y: ArrayLike<number | null | undefined>; runs?: readonly (readonly [number, number])[] }

/** The part of the segment inside the frame, as [t0, t1], or null. */
function inside(ax: number, ay: number, bx: number, by: number, w: number, h: number): [number, number] | null {
  let t0 = 0;
  let t1 = 1;
  for (const [a, d, hi] of [[ax, bx - ax, w], [ay, by - ay, h]] as const) {
    if (d === 0) { if (a < 0 || a > hi) return null; continue; }
    const p = (0 - a) / d;
    const q = (hi - a) / d;
    t0 = Math.max(t0, Math.min(p, q));
    t1 = Math.min(t1, Math.max(p, q));
  }
  return t1 >= t0 ? [t0, t1] : null;
}

/** The drawn curves of `u` as frame fractions, or null when the plot has no size or scale yet, or nothing in view. */
export function plotInk(u: uPlot): TablePoints | null {
  const w = u.over?.clientWidth ?? 0;
  const h = u.over?.clientHeight ?? 0;
  if (typeof u.valToPos !== "function" || !u.series || !(w > 0 && h > 0)) return null;
  const cells = new Set<number>();
  const cols = Math.ceil(w / CELL) + 1;
  const mark = (px: number, py: number): void => {
    if (px >= 0 && px <= w && py >= 0 && py <= h) cells.add(Math.round(py / CELL) * cols + Math.round(px / CELL));
  };
  for (let k = 1; k < u.series.length; k++) {
    const s = u.series[k] as uPlot.Series & { qzDense?: Dense };
    if (s.show === false) continue;
    const scale = s.scale ?? "y";
    const dense = s.qzDense;
    const xs = dense?.x ?? u.data[0];
    const ys = dense?.y ?? u.data[k];
    if (!xs || !ys) continue;
    const joined = !!dense || s.width !== 0; // a series of symbols only has no line between them
    const starts = new Set(dense?.runs?.map(([from]) => from));
    let prev: [number, number] | null = null;
    for (let i = 0; i < xs.length; i++) {
      const x = xs[i];
      const y = ys[i];
      if (starts.has(i)) prev = null;
      if (y === undefined) continue; // uPlot's "no gap here"
      const px = x == null ? NaN : u.valToPos(x, "x");
      const py = y === null ? NaN : u.valToPos(y, scale);
      if (!Number.isFinite(px) || !Number.isFinite(py)) { prev = null; continue; }
      mark(px, py);
      const part = prev && joined ? inside(prev[0], prev[1], px, py, w, h) : null;
      if (prev && part) {
        const n = Math.ceil((Math.hypot(px - prev[0], py - prev[1]) * (part[1] - part[0])) / CELL);
        for (let j = 0; j <= n && n > 1; j++) {
          const t = part[0] + ((part[1] - part[0]) * j) / n;
          mark(prev[0] + (px - prev[0]) * t, prev[1] + (py - prev[1]) * t);
        }
      }
      prev = [px, py];
    }
  }
  if (cells.size === 0) return null;
  const out = { x: [] as number[], y: [] as number[], frame: { w, h } };
  for (const c of cells) {
    out.x.push(((c % cols) * CELL) / w);
    out.y.push((Math.floor(c / cols) * CELL) / h);
  }
  return out;
}
