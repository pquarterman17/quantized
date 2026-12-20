// Peak labels that read: each label's text box is placed where it crosses neither the trace, another label nor the
// frame, as near to its tip as such a spot exists. A label with no such spot is LEFT OUT and counted (the caller
// says so; nothing leaves silently). Pure; lib/peakLabels.ts keeps the older tier placement for log axes.
//
// WHAT AN ANNOTATION IS. A dot at (x, y) and its text right of the dot, the text's foot a little above the dot's
// level (`annotationLabelX` / `annotationLayout` in lib/annotationGeometry.ts); left of the dot when the right does
// not fit the plot frame (a dot inside the frame keeps its label inside it, calc/figure_note_side.py is the export's
// twin of that rule). So the only way to move the TEXT is to move the DOT, and the dot stays within a couple of
// text heights of the tip it names: a dip's dot goes one text box below its tip (the text then stands under the dip,
// not inside its V), a peak's one above, and the search widens sideways and then to the other side when that spot
// is crossed. Working space is the plot in fractions: u across (screen left to right), v up, both 0..1.

import type { LabelPlacement } from "./peakLabels";

export interface ClearPoint {
  /** The tip the label names (data x, y). */
  x: number;
  y: number;
  /** A dip: the label goes below it first. */
  below?: boolean;
}

export interface ClearGeometry {
  /** One text line's height and one character's width, as fractions of the plot's height and width. */
  boxH: number;
  charW: number;
  /** The dot to the text (6 px) and the text's foot above the dot (2 px), same units. */
  gapU: number;
  gapV: number;
}

/** What the canvas draws at 100 % on a 770 x 660 px plot (font ~15 px: 8.1 px a digit, a 20 px line); the export's
 *  labels are about 20 % larger against its smaller frame, so the floor below is the larger of the two. */
export const DEFAULT_GEOMETRY: ClearGeometry = { boxH: 0.05, charW: 0.0125, gapU: 0.008, gapV: 0.004 };

export interface ClearResult {
  /** Per input, in order: where its dot goes, or null (left out). */
  placements: (LabelPlacement | null)[];
  /** How many were left out, and the first reason in words. */
  leftOut: number;
}

interface Box { x0: number; x1: number; y0: number; y1: number }

const PAD_U = 0.003;
const PAD_V = 0.006;
const MAX_TRACE = 6000;

const overlap = (a: Box, b: Box): boolean => a.x0 < b.x1 && b.x0 < a.x1 && a.y0 < b.y1 && b.y0 < a.y1;

/** Does the segment (ax, ay)-(bx, by) pass through the box (Liang-Barsky)? */
function segmentHits(ax: number, ay: number, bx: number, by: number, r: Box): boolean {
  let t0 = 0;
  let t1 = 1;
  const dx = bx - ax;
  const dy = by - ay;
  const edges: [number, number][] = [[-dx, ax - r.x0], [dx, r.x1 - ax], [-dy, ay - r.y0], [dy, r.y1 - ay]];
  for (const [p, q] of edges) {
    if (p === 0) {
      if (q < 0) return false;
    } else {
      const t = q / p;
      if (p < 0) { if (t > t1) return false; if (t > t0) t0 = t; } else { if (t < t0) return false; if (t < t1) t1 = t; }
    }
  }
  return true;
}

/** The trace as screen-ordered (u, v) points, thinned to its envelope when long. */
function traceUV(
  trace: { x: readonly number[]; y: readonly number[] }, toU: (x: number) => number, toV: (y: number) => number,
): { u: Float64Array; v: Float64Array } {
  const pts: [number, number][] = [];
  for (let i = 0; i < Math.min(trace.x.length, trace.y.length); i++) {
    const u = toU(trace.x[i]!);
    const v = toV(trace.y[i]!);
    if (Number.isFinite(u) && Number.isFinite(v)) pts.push([u, v]);
  }
  pts.sort((a, b) => a[0] - b[0]);
  let use = pts;
  if (pts.length > MAX_TRACE) {
    const per = Math.ceil(pts.length / (MAX_TRACE / 2));
    use = [];
    for (let i = 0; i < pts.length; i += per) {
      const chunk = pts.slice(i, i + per);
      const lo = chunk.reduce((m, p) => (p[1] < m[1] ? p : m));
      const hi = chunk.reduce((m, p) => (p[1] > m[1] ? p : m));
      use.push(...(lo[0] <= hi[0] ? [lo, hi] : [hi, lo]));
    }
  }
  return { u: Float64Array.from(use, (p) => p[0]), v: Float64Array.from(use, (p) => p[1]) };
}

function lowerBound(a: Float64Array, value: number): number {
  let lo = 0;
  let hi = a.length;
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if (a[mid]! < value) lo = mid + 1; else hi = mid;
  }
  return lo;
}

/** Candidate dot offsets from the tip, nearest first: `[du, dv]` in plot fractions. */
function candidates(below: boolean, g: ClearGeometry): [number, number][] {
  const s = below ? -1 : 1;
  const base = below ? g.boxH + 0.012 : 0.05; // a peak keeps the offset it always had; a dip's text must clear its tip
  const out: { c: [number, number]; cost: number }[] = [];
  for (let k = 0; k <= 5; k++) {
    for (const side of [1, -1]) {
      const dv = s * side * (base + k * 0.5 * g.boxH);
      const sideCost = side === 1 ? 0 : 3;
      for (const du of [0, 0.03, -0.03, 0.06, -0.06, 0.1, -0.1, 0.16, -0.16]) {
        out.push({ c: [du, dv], cost: k + sideCost + (Math.abs(du) / 0.03) * 0.7 });
      }
    }
  }
  // the dot AT the tip's level, beside it: where a dip at the foot of the view has no room under it
  for (const du of [0.04, -0.04, 0.08, -0.08, 0.14, -0.14]) out.push({ c: [du, 0], cost: 2.5 + Math.abs(du) / 0.04 });
  return out.sort((a, b) => a.cost - b.cost).map((o) => o.c);
}

export function placeLabelsClear(
  points: readonly ClearPoint[],
  labels: readonly string[],
  xRange: readonly [number, number],
  yRange: readonly [number, number],
  trace: { x: readonly number[]; y: readonly number[] },
  opts: { reversed?: boolean; logY?: boolean; geometry?: Partial<ClearGeometry> } = {},
): ClearResult {
  const g: ClearGeometry = { ...DEFAULT_GEOMETRY, ...opts.geometry };
  const [x0, x1] = [Math.min(...xRange), Math.max(...xRange)];
  const [y0, y1] = [Math.min(...yRange), Math.max(...yRange)];
  const xs = x1 - x0 || 1;
  const ys = y1 - y0 || 1;
  const rev = opts.reversed === true;
  const toU = (x: number): number => (rev ? 1 - (x - x0) / xs : (x - x0) / xs);
  const fromU = (u: number): number => x0 + (rev ? 1 - u : u) * xs;
  // a log axis: v is the share of the decades from the bottom of the view to its top (a range must be positive)
  const log = opts.logY === true && y0 > 0;
  const l0 = log ? Math.log10(y0) : 0;
  const ls = log ? Math.log10(y1) - l0 || 1 : 1;
  const toV = (y: number): number => (log ? (Math.log10(y) - l0) / ls : (y - y0) / ys);
  const fromV = (v: number): number => (log ? 10 ** (l0 + v * ls) : y0 + v * ys);
  const line = traceUV(trace, toU, toV);

  const crossesTrace = (b: Box): boolean => {
    const from = Math.max(0, lowerBound(line.u, b.x0) - 1);
    for (let i = from; i < line.u.length - 1 && line.u[i]! <= b.x1 + 1e-12; i++) {
      if (segmentHits(line.u[i]!, line.v[i]!, line.u[i + 1]!, line.v[i + 1]!, b)) return true;
    }
    return false;
  };

  const order = points.map((_, i) => i).sort((a, b) => toU(points[a]!.x) - toU(points[b]!.x) || a - b);
  const placed: Box[] = [];
  const out: (LabelPlacement | null)[] = new Array(points.length).fill(null);
  let leftOut = 0;
  for (const i of order) {
    const p = points[i]!;
    const w = Math.max(1, labels[i]!.length) * g.charW;
    const tu = toU(p.x);
    const tv = toV(p.y);
    let chosen: { u: number; v: number; box: Box } | null = null;
    for (const [du, dv] of candidates(p.below === true, g)) {
      const u = tu + du;
      const v = tv + dv;
      if (u < 0 || u > 1 || v < 0 || v > 1) continue; // the dot itself stays on the plot
      // the side as the canvas decides it (annotationLabelX): right of the dot, left when the right leaves the frame
      let left = u + g.gapU;
      if (left + w > 1) left = u - g.gapU - w;
      if (left < 0) continue;
      const box: Box = { x0: left - PAD_U, x1: left + w + PAD_U, y0: v + g.gapV - PAD_V, y1: v + g.gapV + g.boxH - 0.01 + PAD_V };
      if (box.y1 > 1) continue; // the text would leave the top of the frame
      if (placed.some((q) => overlap(box, q))) continue;
      if (crossesTrace(box)) continue;
      chosen = { u, v, box };
      break;
    }
    if (chosen) {
      placed.push(chosen.box);
      out[i] = { x: fromU(chosen.u), y: fromV(chosen.v) };
    } else {
      leftOut++;
    }
  }
  return { placements: out, leftOut };
}
