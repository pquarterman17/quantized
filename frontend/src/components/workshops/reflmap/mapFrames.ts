// The map as the window draws it: one row per sample angle, x = 2theta - 2
// omega (so the specular beam is a straight vertical line), values as count
// rates. Pure.

import type { DataStruct } from "../../../lib/types";

export interface Frame {
  omega: number;
  /** 2theta - 2 omega per channel, ascending. */
  x: Float64Array;
  /** Counts per second per channel (NaN = none). */
  rate: Float64Array;
}

export interface MapFrames {
  frames: Frame[]; // ascending omega
  lo: number;
  hi: number;
  omegaLo: number;
  omegaHi: number;
  /** Colour-scale ends (counts/s, both > 0). */
  min: number;
  max: number;
}

export function mapFrames(d: DataStruct): MapFrames {
  const col = (name: string): number => d.labels.indexOf(name);
  const [t, o, c] = [col("2Theta"), col("Omega"), col("Intensity")];
  const time = Number(d.metadata["counting_time"]);
  const scale = d.units[c] !== "cps" && time > 0 ? 1 / time : 1;
  const [nf, np] = (d.metadata["map_shape"] as number[]).map(Number);
  let groups: number[][] = Array.from({ length: nf }, (_, k) => Array.from({ length: np }, (_, j) => k * np + j));
  if (d.metadata["mesh_kind"] === "coupled") {
    // Each frame is a 2theta-omega scan: regroup its points by sample angle.
    const step = Math.abs(d.values[1][o] - d.values[0][o]) || 0.01;
    const bins = new Map<number, number[]>();
    d.values.forEach((row, i) => {
      const k = Math.round(row[o] / step);
      const bin = bins.get(k);
      if (bin) bin.push(i);
      else bins.set(k, [i]);
    });
    groups = [...bins.values()].filter((g) => g.length >= 2);
  }
  let [lo, hi, min, max] = [Infinity, -Infinity, Infinity, 0];
  const frames = groups.map((g): Frame => {
    const pts = g.map((i) => ({ x: d.values[i][t] - 2 * d.values[i][o], y: d.values[i][c] * scale })).sort((a, b) => a.x - b.x);
    for (const p of pts) {
      if (p.y > 0) { if (p.y < min) min = p.y; if (p.y > max) max = p.y; }
    }
    lo = Math.min(lo, pts[0].x);
    hi = Math.max(hi, pts[pts.length - 1].x);
    return {
      omega: g.reduce((s, i) => s + d.values[i][o], 0) / g.length,
      x: Float64Array.from(pts, (p) => p.x),
      rate: Float64Array.from(pts, (p) => p.y),
    };
  }).sort((a, b) => a.omega - b.omega);
  if (!(max > 0)) [min, max] = [1, 10];
  return { frames, lo, hi, omegaLo: frames[0].omega, omegaHi: frames[frames.length - 1].omega, min, max: Math.max(max, min * 10) };
}

/** Index of the value in ascending `a` nearest to `v`. */
export function nearest(a: ArrayLike<number>, v: number): number {
  let [lo, hi] = [0, a.length - 1];
  while (hi - lo > 1) {
    const mid = (lo + hi) >> 1;
    if (a[mid] < v) lo = mid;
    else hi = mid;
  }
  return Math.abs(a[lo] - v) <= Math.abs(a[hi] - v) ? lo : hi;
}

/** Round tick positions covering [lo, hi]. */
export function ticks(lo: number, hi: number, about: number): number[] {
  const raw = (hi - lo) / Math.max(about, 1);
  const pow = 10 ** Math.floor(Math.log10(raw));
  const step = [1, 2, 5, 10].map((m) => m * pow).find((s) => s >= raw) ?? 10 * pow;
  const out: number[] = [];
  for (let k = Math.ceil(lo / step - 1e-9); k * step <= hi + step * 1e-9; k++) out.push(Number((k * step).toPrecision(12)));
  return out;
}
