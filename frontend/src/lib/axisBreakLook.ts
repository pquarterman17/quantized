// How each break of an axis is drawn: its gap, the share of the axis the part after it takes, and that part's own
// step (`AxisFormat.breakLook`; the axis popup's break table). The math twin of `calc/axis_break_look.py`; both read
// `tests/fixtures/wire/axis_break_look.json`.
//
// A break without a typed value keeps today's look (a gap of 4 % of the kept data span, the same scale on both
// sides), so a plot nobody touched is drawn as before: those plots never come through here. A BREAK MODEL is a
// piecewise linear map of data -> position: the part before the first break has slope 1; the part after break i
// has a slope that gives it its typed share; a gap is `gap` position units wide. Positions are in "kept data
// units"; only ratios matter to the canvas. Shares and gaps are percent of the whole axis as the DATA spans it
// (the first value to the last), not of the padded view. Pure, dependency free; lazy with `lib/axisExtras.ts`.

import { BREAK_GAP_FRACTION, autoBreakStep, type AxisBreak } from "./axisBreaks";
import type { BreakLook } from "./axisFormat";

/** One break's valid typed values (all optional). */
export interface RowLook { gap?: number; share?: number; step?: number }

export const MAX_BREAK_GAP = 30;
export const MAX_BREAK_SHARE = 90;
/** All typed gaps and shares together stay under this many percent, or none of them is used. */
export const MAX_BREAK_TOTAL = 90;

const fin = (v: unknown): v is number => typeof v === "number" && Number.isFinite(v);

/** `raw` (a file's value: untrusted) read against the valid `breaks`: per break, its valid typed values (matched by
 *  its own `from`, never by position), and whether the X axis is one broken axis. */
export function readBreakLook(raw: BreakLook | undefined, breaks: readonly AxisBreak[]): { one: boolean; rows: (RowLook | undefined)[] } {
  const src = raw && typeof raw === "object" ? raw : {};
  const list = Array.isArray(src.rows) ? src.rows : [];
  const rows = breaks.map(([lo]) => {
    const r = list.find((x) => x && typeof x === "object" && x.at === lo);
    if (!r) return undefined;
    const out: RowLook = {
      ...(fin(r.gap) && r.gap > 0 && r.gap <= MAX_BREAK_GAP ? { gap: r.gap } : {}),
      ...(fin(r.share) && r.share > 0 && r.share <= MAX_BREAK_SHARE ? { share: r.share } : {}),
      ...(fin(r.step) && r.step > 0 ? { step: r.step } : {}),
    };
    return Object.keys(out).length ? out : undefined;
  });
  return { one: src.one === true, rows };
}

/** True when some row types a gap or a share (a step alone changes no position). */
export const movesPositions = (rows: readonly (RowLook | undefined)[]): boolean => rows.some((r) => r && (r.gap !== undefined || r.share !== undefined));

export interface BreakModel {
  breaks: readonly AxisBreak[];
  /** Per break: the gap, position units. */
  gaps: number[];
  /** Per part (n + 1): position units per data unit. */
  slopes: number[];
  /** Per part: its own typed step (part 0 has none). */
  steps: (number | null)[];
  /** The knots: data values `lo0, hi0, lo1, hi1, ...` and their positions. */
  xs: number[];
  ps: number[];
}

/** The model of `breaks` with `rows`, for data spanning `[dMin, dMax]`. A typed share needs data in its part, and the
 *  typed percents must leave room; otherwise those values are not used (the break keeps today's look). */
export function breakModel(breaks: readonly AxisBreak[], rows: readonly (RowLook | undefined)[], dMin: number, dMax: number): BreakModel {
  const n = breaks.length;
  const len: number[] = [];
  for (let j = 0; j <= n; j++) {
    const a = j === 0 ? dMin : breaks[j - 1][1];
    const b = j === n ? dMax : breaks[j][0];
    len.push(Number.isFinite(b - a) ? Math.max(b - a, 0) : 0);
  }
  const kept = len.reduce((s, v) => s + v, 0);
  const usable = kept > 0;
  let share = len.map((_l, j) => (usable && j > 0 && len[j] > 0 ? (rows[j - 1]?.share ?? 0) / 100 : 0));
  let gap = breaks.map((_b, i) => (usable ? (rows[i]?.gap ?? 0) / 100 : 0));
  if (share.reduce((s, v) => s + v, 0) + gap.reduce((s, v) => s + v, 0) >= MAX_BREAK_TOTAL / 100) {
    share = share.map(() => 0);
    gap = gap.map(() => 0);
  }
  const typed = share.reduce((s, v) => s + v, 0) + gap.reduce((s, v) => s + v, 0);
  const plain = len.reduce((s, v, j) => s + (share[j] > 0 ? 0 : v), 0);
  const nGap = gap.filter((g) => g === 0).length;
  const unit = usable ? kept : 1;
  const total = (plain + BREAK_GAP_FRACTION * unit * nGap) / (1 - typed);
  const ok = total > 0 && Number.isFinite(total);
  const gaps = gap.map((g) => (ok && g > 0 ? g * total : BREAK_GAP_FRACTION * unit));
  const slopes = len.map((l, j) => (ok && share[j] > 0 ? (share[j] * total) / l : 1));
  const xs: number[] = [];
  const ps: number[] = [];
  let p = breaks[0][0];
  for (let i = 0; i < n; i++) {
    xs.push(breaks[i][0], breaks[i][1]);
    ps.push(p, p + gaps[i]);
    p += gaps[i];
    if (i + 1 < n) p += slopes[i + 1] * (breaks[i + 1][0] - breaks[i][1]);
  }
  return { breaks, gaps, slopes, steps: [null, ...breaks.map((_b, i) => rows[i]?.step ?? null)], xs, ps };
}

/** Linear interpolation over knots `xs` -> `ys`, extended past both ends with the given slopes. */
function interp(v: number, xs: readonly number[], ys: readonly number[], slopeLo: number, slopeHi: number): number {
  const last = xs.length - 1;
  if (v <= xs[0]) return ys[0] + slopeLo * (v - xs[0]);
  if (v >= xs[last]) return ys[last] + slopeHi * (v - xs[last]);
  let i = 0;
  while (v > xs[i + 1]) i++;
  return ys[i] + ((ys[i + 1] - ys[i]) * (v - xs[i])) / (xs[i + 1] - xs[i]);
}

/** Data value -> position along the broken axis. */
export const modelForward = (v: number, m: BreakModel): number => interp(v, m.xs, m.ps, 1, m.slopes[m.slopes.length - 1]);

/** Position -> data value (the inverse of `modelForward`). */
export const modelBackward = (p: number, m: BreakModel): number => interp(p, m.ps, m.xs, 1, 1 / m.slopes[m.slopes.length - 1]);

/** The part of `[v0, v1]` a position span covers without the gaps in it. */
function keptSpan(v0: number, v1: number, m: BreakModel): number {
  let span = modelForward(v1, m) - modelForward(v0, m);
  m.breaks.forEach(([lo, hi], i) => {
    const t = (v: number) => Math.min(Math.max((v - lo) / (hi - lo), 0), 1);
    span -= m.gaps[i] * (t(v1) - t(v0));
  });
  return span;
}

/** The auto range over data `[dMin, dMax]`: 10 % of the kept span each side, never across zero. */
export function modelAutoRange(dMin: number, dMax: number, m: BreakModel): [number, number] {
  const span = keptSpan(dMin, dMax, m);
  const p0 = modelForward(dMin, m);
  const p1 = modelForward(dMax, m);
  const pad = (span > 0 ? span : Math.abs(p1) || 1) * 0.1;
  const lo = modelBackward(p0 - pad, m);
  const hi = modelBackward(p1 + pad, m);
  return [dMin >= 0 && lo < 0 ? 0 : lo, dMax <= 0 && hi > 0 ? 0 : hi];
}

/** Major ticks of the broken axis showing `[min, max]`: in each part whole multiples of its own step (else the axis'
 *  typed step, else the automatic one), never inside a break nor on its edge. */
export function modelTicks(min: number, max: number, m: BreakModel, step?: number | null): number[] {
  if (!Number.isFinite(min) || !Number.isFinite(max) || !(max > min)) return [];
  const base = step != null && step > 0 && Number.isFinite(step) ? step : autoBreakStep(min, max, m.breaks);
  const out: number[] = [];
  for (let j = 0; j <= m.breaks.length; j++) {
    const a = Math.max(min, j === 0 ? -Infinity : m.breaks[j - 1][1]);
    const b = Math.min(max, j === m.breaks.length ? Infinity : m.breaks[j][0]);
    if (!(b >= a)) continue;
    const st = m.steps[j] ?? base;
    const first = Math.ceil(a / st - 1e-9);
    const last = Math.floor(b / st + 1e-9);
    if (last - first > 2000) return [];
    for (let k = first; k <= last; k++) {
      const v = Number((k * st).toPrecision(12));
      if (!m.breaks.some(([lo, hi]) => v >= lo && v <= hi)) out.push(v);
    }
  }
  return out;
}
