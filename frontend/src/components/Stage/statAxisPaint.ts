// How the Canvas painters apply the page's axis settings (`lib/statAxisView`): the domain a painter draws (typed range,
// reversed), the tick set (step, minor count, number format). The canvas painters take no options object, so the
// settings are held for the duration of ONE synchronous paint (`paintWithAxes`, the way `statLegendFont` holds the
// legend font) and read back by the shared axis drawers (`statAxisDraw`) and by a painter's domain line. With nothing
// set (`null`) every function returns what the painters always drew.

import { niceTicks } from "../../lib/niceTicks";
import type { StatAxisSide, StatAxisView, StatScale } from "../../lib/statAxisView";
import { tickFormatter } from "../../lib/uplotOpts";

let current: StatAxisView | null = null;

/** Run one synchronous paint with `view` as the axis settings. */
export function paintWithAxes<T>(view: StatAxisView | null | undefined, paint: () => T): T {
  current = view ?? null;
  try {
    return paint();
  } finally {
    current = null;
  }
}

/** Whether the paint in hand draws the axis line on `side` (an imported page may draw fewer than four, `StatAxisView.frame`); its tick marks follow. */
export const axisLineShown = (side: "bottom" | "left"): boolean => !Array.isArray(current?.frame) || (current.frame as readonly string[]).includes(side);

/** What the last paint of a view's plot resolved on each axis: the domain it drew (low first) and its major tick values. */
export interface ResolvedAxis {
  domain: [number, number];
  ticks: number[];
}
/** An axis as one paint drew it, with its direction: what the notes layer maps data units through (`captureAxes`). */
export interface DrawnAxis extends ResolvedAxis {
  reversed: boolean;
}
let sink: Partial<Record<"x" | "y", DrawnAxis>> | null = null;

/** Run one synchronous paint and return the axes it drew, whether or not the page set any axis settings. Only a paint that goes through here
 *  is read; a later paint that does not writes into an object nobody holds. */
export const captureAxes = <T,>(paint: () => T) => {
  const axes: Partial<Record<"x" | "y", DrawnAxis>> = {};
  sink = axes;
  return { value: paint(), axes };
};
const resolved = new WeakMap<StatAxisView, Partial<Record<"x" | "y", ResolvedAxis>>>();

/** Called by the shared axis drawers while painting a plot that has settings: remember the axis as drawn. */
export function recordAxis(role: "x" | "y", domain: [number, number], ticks: number[]): void {
  const [lo, hi] = domain[0] <= domain[1] ? domain : [domain[1], domain[0]];
  if (sink) sink[role] = { domain: [lo, hi], ticks, reversed: domain[0] > domain[1] };
  if (!current) return;
  resolved.set(current, { ...resolved.get(current), [role]: { domain: [lo, hi], ticks } });
}

/** The view with the axes as the canvas drew them (domain and major ticks), for the export: the figure then ticks where
 *  the screen does. A plot never painted, and a facet grid (whose panels each have their own), send the view as it is. */
export function withResolvedAxes(view: StatAxisView, faceted: boolean): StatAxisView {
  const r = faceted ? undefined : resolved.get(view);
  return r ? { ...view, x: { ...view.x, ...r.x }, y: { ...view.y, ...r.y } } : view;
}

/** The caption of an axis: nothing where the page proves its title hidden, else the typed title, else the plot's own `name`. */
export const axisCaption = (side: StatAxisSide | null, name: string): string => (side?.blank ? "" : side?.title || name);

/** The settings of the horizontal ("x") or vertical ("y") screen axis in this paint, or null. */
export const axisSide = (role: "x" | "y"): StatAxisSide | null => current?.[role] ?? null;

/** The domain a painter draws on axis `role`: its own `computed` domain with the typed range laid over it (an end left
 *  automatic keeps the painter's) and, for a reversed axis, its ends swapped (the painters map `(v - d0) / (d1 - d0)`,
 *  so a swapped pair runs the axis backwards). */
export function axisDomain(role: "x" | "y", computed: [number, number], drawn: readonly number[] = []): [number, number] {
  const s = axisSide(role);
  if (!s) return computed;
  let d = computed;
  if (s.scale !== "linear") d = [computed[0] > 0 ? computed[0] : positiveMin(drawn, computed[1]), computed[1]]; // a log axis starts at the lowest value it can draw
  if (s.lim) {
    const typed = (v: number | null, own: number) => (v === null || (s.scale !== "linear" && !(v > 0)) ? own : v); // an end at or below zero cannot be a log axis' end
    const [lo, hi] = [typed(s.lim[0], d[0]), typed(s.lim[1], d[1])];
    if (hi > lo) d = [lo, hi]; // a range that crosses itself is not drawn
  }
  if (s.scale !== "linear" && !(d[1] > d[0] && d[0] > 0)) d = [1, 10]; // nothing drawable: a decade, so the axis is still an axis
  return s.reversed ? [d[1], d[0]] : d;
}

/** The smallest value above zero in `values`, or a thousandth of `top` when there is none. */
const positiveMin = (values: readonly number[], top: number): number => {
  let m = Infinity;
  for (const v of values) if (v > 0 && v < m) m = v;
  return Number.isFinite(m) ? m : top > 0 ? top / 1000 : 1;
};

/** A value on the scale's own coordinate (a power of the base for the log scales); NaN where it cannot be drawn. */
export function onScale(scale: StatScale, v: number): number {
  if (scale === "linear") return v;
  return v > 0 ? (scale === "log" ? Math.log10(v) : scale === "ln" ? Math.log(v) : Math.log2(v)) : NaN;
}

/** The scale's coordinate back to the value. */
const fromScale = (scale: StatScale, t: number): number => (scale === "linear" ? t : scale === "log" ? 10 ** t : scale === "ln" ? Math.exp(t) : 2 ** t);

/** Where a value falls along axis `role` over `domain`, 0 at its first end and 1 at its last (NaN where the value cannot be
 *  drawn on the axis' scale: zero or below on a log axis; the painters' canvas calls then draw nothing for it). On a linear
 *  axis it is the `(v - d0) / (d1 - d0)` every painter always used. */
export function axisFrac(role: "x" | "y", domain: [number, number]): (v: number) => number {
  const scale = axisSide(role)?.scale ?? "linear";
  if (scale === "linear") return (v) => (v - domain[0]) / (domain[1] - domain[0]);
  const [t0, t1] = [onScale(scale, domain[0]), onScale(scale, domain[1])];
  return (v) => (onScale(scale, v) - t0) / (t1 - t0);
}

export interface TickSet {
  major: number[];
  labels: string[];
  minor: number[];
  /** Where the minor grid lines run. */
  gridMinor: number[];
}

/** Round to the 12 significant figures the arithmetic keeps, so 0.1 + 0.2 reads 0.3. */
const clean = (v: number) => Number(v.toPrecision(12));

function multiples(lo: number, hi: number, step: number): number[] {
  const n0 = Math.ceil(lo / step - 1e-9);
  const n1 = Math.floor(hi / step + 1e-9);
  if (!(n1 - n0 < 400)) return niceTicks(lo, hi); // a step far under the span: the painter's own ticks
  return Array.from({ length: n1 - n0 + 1 }, (_, i) => clean((n0 + i) * step));
}

/** The label of value `v`: the page's number format when it set one, else the painters' own compact label. */
function label(v: number, side: StatAxisSide, step: number, own: (v: number) => string): string {
  const f = side.fmt;
  if (!f) return own(v);
  const body = f.mode === "auto" ? own(v) : (tickFormatter({ mode: f.mode, digits: f.digits }, "linear")(null as never, [v], 0, 0, step)[0] ?? "");
  return `${f.prefix}${body}${f.suffix}`;
}

/** The ticks of an axis drawn over `domain` (possibly reversed) under `side`'s settings. */
export function axisTicks(domain: [number, number], side: StatAxisSide, own: (v: number) => string): TickSet {
  const [lo, hi] = domain[0] <= domain[1] ? domain : [domain[1], domain[0]];
  if (side.scale !== "linear") return logTicks(lo, hi, side, own);
  const major = side.step ? multiples(lo, hi, side.step) : niceTicks(lo, hi);
  const incr = major.length > 1 ? Math.abs(major[1] - major[0]) : hi - lo;
  const between = (n: number): number[] => {
    const out: number[] = [];
    if (!n || major.length === 0) return out;
    for (let t = major[0] - incr; t <= hi + incr * 1e-6; t += incr) {
      for (let j = 1; j <= n; j++) {
        const m = clean(t + (incr * j) / (n + 1));
        if (m > lo && m < hi) out.push(m);
      }
    }
    return out;
  };
  const minor = between(side.minor);
  const gridMinor = side.minor ? minor : side.grid?.minor ? between(1) : []; // minor grid lines with no minor ticks: one midway, no tick marks
  return { major, labels: major.map((t) => label(t, side, incr, own)), minor, gridMinor };
}

/** Ticks of a log axis over `lo`..`hi` (both above zero): a major at every power of the base inside it (every few powers on a
 *  very wide axis), minor ticks at 2..9 times a power (as many of them as the setting asks, up to the base minus one). */
function logTicks(lo: number, hi: number, side: StatAxisSide, own: (v: number) => string): TickSet {
  const { scale } = side;
  const base = scale === "log" ? 10 : scale === "ln" ? Math.E : 2;
  const [k0, k1] = [Math.ceil(onScale(scale, lo) - 1e-9), Math.floor(onScale(scale, hi) + 1e-9)];
  const every = Math.max(1, Math.ceil((k1 - k0 + 1) / 8));
  const major: number[] = [];
  for (let k = k0; k <= k1; k += every) major.push(clean(fromScale(scale, k)));
  const between = (n: number): number[] => {
    const out: number[] = [];
    const ratios = Array.from({ length: Math.max(0, Math.min(n, Math.ceil(base) - 2)) }, (_, i) => i + 2);
    if (every !== 1) return out;
    for (let k = k0 - 1; k <= k1; k++) {
      for (const r of ratios) {
        const v = clean(r * fromScale(scale, k));
        if (v > lo && v < hi) out.push(v);
      }
    }
    return out;
  };
  const minor = between(side.minor);
  const gridMinor = side.minor ? minor : side.grid?.minor ? between(8) : []; // minor grid lines with no minor ticks: every 2..9
  return { major, labels: major.map((v) => label(v, side, 0, own)), minor, gridMinor };
}

/** The vertical position of a value over `domain` on the plot rectangle `rect` (the painters' `vy`): linear unless the axis has a scale. */
export function valueY(rect: { y: number; h: number }, domain: [number, number]): (v: number) => number {
  const f = axisFrac("y", domain);
  return (v) => rect.y + rect.h - f(v) * rect.h;
}
