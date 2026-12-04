// How the Canvas painters apply the page's axis settings (`lib/statAxisView`): the domain a painter draws (typed range,
// reversed), the tick set (step, minor count, number format). The canvas painters take no options object, so the
// settings are held for the duration of ONE synchronous paint (`paintWithAxes`, the way `statLegendFont` holds the
// legend font) and read back by the shared axis drawers (`statAxisDraw`) and by a painter's domain line. With nothing
// set (`null`) every function returns what the painters always drew.

import { niceTicks } from "../../lib/niceTicks";
import type { StatAxisSide, StatAxisView } from "../../lib/statAxisView";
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

/** What the last paint of a view's plot resolved on each axis: the domain it drew (low first) and its major tick values. */
export interface ResolvedAxis {
  domain: [number, number];
  ticks: number[];
}
const resolved = new WeakMap<StatAxisView, Partial<Record<"x" | "y", ResolvedAxis>>>();

/** Called by the shared axis drawers while painting a plot that has settings: remember the axis as drawn. */
export function recordAxis(role: "x" | "y", domain: [number, number], ticks: number[]): void {
  if (!current) return;
  const [lo, hi] = domain[0] <= domain[1] ? domain : [domain[1], domain[0]];
  resolved.set(current, { ...resolved.get(current), [role]: { domain: [lo, hi], ticks } });
}

/** The view with the axes as the canvas drew them (domain and major ticks), for the export: the figure then ticks where
 *  the screen does. A plot never painted, and a facet grid (whose panels each have their own), send the view as it is. */
export function withResolvedAxes(view: StatAxisView, faceted: boolean): StatAxisView {
  const r = faceted ? undefined : resolved.get(view);
  return r ? { ...view, x: { ...view.x, ...r.x }, y: { ...view.y, ...r.y } } : view;
}

/** The settings of the horizontal ("x") or vertical ("y") screen axis in this paint, or null. */
export const axisSide = (role: "x" | "y"): StatAxisSide | null => current?.[role] ?? null;

/** The domain a painter draws on axis `role`: its own `computed` domain with the typed range laid over it (an end left
 *  automatic keeps the painter's) and, for a reversed axis, its ends swapped (the painters map `(v - d0) / (d1 - d0)`,
 *  so a swapped pair runs the axis backwards). */
export function axisDomain(role: "x" | "y", computed: [number, number]): [number, number] {
  const s = axisSide(role);
  if (!s) return computed;
  let d = computed;
  if (s.lim) {
    d = [s.lim[0] ?? computed[0], s.lim[1] ?? computed[1]];
    if (!(d[1] > d[0])) d = computed; // a range that crosses itself is not drawn
  }
  return s.reversed ? [d[1], d[0]] : d;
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
