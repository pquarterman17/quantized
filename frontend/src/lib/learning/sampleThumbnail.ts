// A small picture of each sample in the gallery, drawn from the SAME generated worksheet the sample opens, so the
// card shows the data the graph will show. Pure: DataStruct in, drawing primitives out in a 100 x 60 box (y down).
// It is a sketch of the graph's shape, not the graph: no axes, no numbers.

import type { DataStruct } from "../types";

export const THUMB_W = 100;
export const THUMB_H = 60;
const PAD = 5;

export type ThumbItem =
  | { t: "line"; pts: [number, number][] }
  | { t: "dot"; x: number; y: number; r: number; v: number }
  | { t: "bar"; x: number; y1: number; y2: number }
  | { t: "box"; x: number; w: number; min: number; q1: number; med: number; q3: number; max: number }
  | { t: "cell"; x: number; y: number; w: number; h: number; v: number }
  | { t: "tri"; pts: [number, number][] };

/** `v` mapped from [lo, hi] onto [a, b]; a flat range lands mid-way (never NaN). */
export function lin(v: number, lo: number, hi: number, a: number, b: number): number {
  return hi === lo ? (a + b) / 2 : a + ((v - lo) / (hi - lo)) * (b - a);
}

/** Linear-interpolation quantile of an ascending list (numpy's default `percentile`). */
export function quantile(sorted: readonly number[], q: number): number {
  const pos = q * (sorted.length - 1);
  const i = Math.floor(pos);
  return sorted[i]! + (pos - i) * ((sorted[Math.min(i + 1, sorted.length - 1)] ?? sorted[i]!) - sorted[i]!);
}

const col = (d: DataStruct, k: number): number[] => d.values.map((r) => r[k]!);
const extent = (v: readonly number[]): [number, number] => [Math.min(...v), Math.max(...v)];
const xs = (x: readonly number[]) => { const [lo, hi] = extent(x); return (v: number) => lin(v, lo, hi, PAD, THUMB_W - PAD); };
const ys = (y: readonly number[]) => { const [lo, hi] = extent(y); return (v: number) => lin(v, lo, hi, THUMB_H - PAD, PAD); };
const unit = (z: readonly number[]) => { const [lo, hi] = extent(z); return (v: number) => lin(v, lo, hi, 0, 1); };

function pointsAndBars(d: DataStruct): ThumbItem[] {
  const y = col(d, 0);
  const err = col(d, 1);
  const px = xs(d.time);
  const py = ys([...y.map((v, i) => v - err[i]!), ...y.map((v, i) => v + err[i]!)]);
  return y.flatMap((v, i): ThumbItem[] => [
    { t: "bar", x: px(d.time[i]!), y1: py(v - err[i]!), y2: py(v + err[i]!) },
    { t: "dot", x: px(d.time[i]!), y: py(v), r: 1.6, v: 1 },
  ]);
}

function fitAndData(d: DataStruct): ThumbItem[] {
  const y = col(d, 0);
  const fit = col(d, 1);
  const px = xs(d.time);
  const py = ys([...y, ...fit]);
  return [
    { t: "line", pts: fit.map((v, i): [number, number] => [px(d.time[i]!), py(v)]) },
    ...y.map((v, i): ThumbItem => ({ t: "dot", x: px(d.time[i]!), y: py(v), r: 1.4, v: 1 })),
  ];
}

/** One box per group level: the five-number summary of the response, groups left to right in level order. */
function groupBoxes(d: DataStruct): ThumbItem[] {
  const groups = new Map<number, number[]>();
  d.values.forEach((r) => groups.set(r[0]!, [...(groups.get(r[0]!) ?? []), r[1]!]));
  const levels = [...groups.keys()].sort((a, b) => a - b);
  const py = ys(col(d, 1));
  const slot = (THUMB_W - 2 * PAD) / levels.length;
  return levels.map((g, i): ThumbItem => {
    const v = groups.get(g)!.sort((a, b) => a - b);
    return {
      t: "box", x: PAD + slot * (i + 0.5), w: slot * 0.45,
      min: py(v[0]!), q1: py(quantile(v, 0.25)), med: py(quantile(v, 0.5)), q3: py(quantile(v, 0.75)), max: py(v[v.length - 1]!),
    };
  });
}

const side = (d: DataStruct): number => Math.round(Math.sqrt(d.values.length));

/** The map as a grid of cells shaded by intensity (row-major, y fastest, as the generator writes it). */
function heatCells(d: DataStruct): ThumbItem[] {
  const n = side(d);
  const v = unit(col(d, 2));
  const cw = (THUMB_W - 2 * PAD) / n;
  const ch = (THUMB_H - 2 * PAD) / n;
  return d.values.map((r, k): ThumbItem => ({ t: "cell", x: PAD + Math.floor(k / n) * cw, y: PAD + (n - 1 - (k % n)) * ch, w: cw, h: ch, v: v(r[2]!) }));
}

/** The same grid as a rotatable surface would show it: one ridge line per grid row, rows stacked front to back. */
function ridgeLines(d: DataStruct): ThumbItem[] {
  const n = side(d);
  const [lo, hi] = extent(col(d, 2));
  const step = Math.max(1, Math.floor((n - 1) / 8));
  const out: ThumbItem[] = [];
  for (let i = 0; i < n; i += step) {
    const base = lin(i, 0, n - 1, PAD + 8, THUMB_H - PAD);
    out.push({ t: "line", pts: Array.from({ length: n }, (_, j): [number, number] => [lin(j, 0, n - 1, PAD, THUMB_W - PAD), base - lin(d.values[i * n + j]![2]!, lo, hi, 0, 8)]) });
  }
  return out;
}

/** Compositions on their triangle (A top, B bottom left, C bottom right), shaded by the fourth column. */
function ternaryPoints(d: DataStruct): ThumbItem[] {
  const a: [number, number] = [THUMB_W / 2, PAD];
  const b: [number, number] = [PAD + 5, THUMB_H - PAD];
  const c: [number, number] = [THUMB_W - PAD - 5, THUMB_H - PAD];
  const v = unit(col(d, 3));
  const dots = d.values.map((r): ThumbItem => {
    const [fa, fb, fc] = [r[0]! / 100, r[1]! / 100, r[2]! / 100];
    return { t: "dot", r: 1.7, v: v(r[3]!), x: fa * a[0] + fb * b[0] + fc * c[0], y: fa * a[1] + fb * b[1] + fc * c[1] };
  });
  return [{ t: "tri", pts: [a, b, c] }, ...dots];
}

export type ThumbFamily = "errorbars" | "statistics" | "map" | "fit" | "ternary" | "surface";

/** The drawing for one sample family. */
export function sampleThumbnail(family: ThumbFamily, d: DataStruct): ThumbItem[] {
  switch (family) {
    case "errorbars": return pointsAndBars(d);
    case "fit": return fitAndData(d);
    case "statistics": return groupBoxes(d);
    case "map": return heatCells(d);
    case "surface": return ridgeLines(d);
    case "ternary": return ternaryPoints(d);
  }
}
