// Ticks an Origin author typed one by one (`custom.origin`, F-1701) lie ON TOP of the axis' own ticks: the automatic majors
// stay, a typed text stands where its value lies, and an automatic number that would run into it gives way (its tick stays).
// A typed empty text blanks the number only while its value is an end of the view. `calc/axis_typed_overlay.py` draws the same
// for the export. A hand-made typed list (no `origin`) still replaces every major (lib/axisScaleExtras.ts).

import type uPlot from "uplot";

import type { CustomTicks } from "./axisFormat";
import { plainLabel } from "./axisScales";

type Splits = (u: uPlot, axisIdx: number, min: number, max: number, incr?: number, space?: number) => number[];
type Filter = (u: uPlot, splits: number[], axisIdx: number, space: number, incr: number) => (number | null)[];
type Values = (u: uPlot, splits: number[], axisIdx: number, space: number, incr: number) => (string | number | null)[];

/** A label's size along the axis, in font sizes: per character beside each other, one line when stacked. */
const CHAR_EM = 0.55;
/** The room an automatic number keeps from a typed one, in font sizes. */
const PAD_EM = 0.25;
/** The room a line's box has that its digits do not use: two typed numbers stacked may share it. */
const STACKED_SPARE_EM = 0.2;

const same = (a: number, b: number, span: number): boolean => Math.abs(a - b) <= span * 1e-9;

/** The typed entries drawn in the view `[min, max]`: a text in range, or an empty one at an end of the view. */
export function typedInView(c: CustomTicks, min: number, max: number, ok: (v: number) => boolean): { at: number; label: string }[] {
  const [lo, hi] = min <= max ? [min, max] : [max, min];
  const span = hi - lo;
  return c.at
    .map((at, i) => ({ at, label: c.labels?.[i]?.trim() ? c.labels[i] : "" }))
    .filter(({ at, label }) => ok(at) && (label ? at >= lo - span * 1e-9 && at <= hi + span * 1e-9 : same(at, lo, span) || same(at, hi, span)));
}

/** The labels to leave out, by index of `items` (in axis value order): a typed one that runs into the typed one before
 *  it, and an automatic one that runs into a typed one. `pos` and `size` in one unit; `font` is the font size in it. */
export function crowdedLabels(items: readonly { pos: number; text: string; typed: boolean }[], font: number, vertical: boolean): Set<number> {
  const size = (t: string): number => (vertical ? font : CHAR_EM * font * t.length);
  const out = new Set<number>();
  const kept: { pos: number; text: string }[] = [];
  const hits = (i: number, pad: number) => kept.some((k) => Math.abs(k.pos - items[i].pos) < (size(k.text) + size(items[i].text)) / 2 + pad);
  const order = items.map((_, i) => i); // by axis value, so screen and export (pixels run the other way up) agree
  for (const i of order) {
    if (!items[i].typed || !items[i].text) continue;
    if (hits(i, vertical ? -STACKED_SPARE_EM * font : 0)) out.add(i);
    else kept.push(items[i]);
  }
  for (const i of order) if (!items[i].typed && items[i].text && hits(i, PAD_EM * font)) out.add(i);
  return out;
}

/** The multiples of `step` in the view (the automatic majors of a linear axis). */
function multiples(min: number, max: number, step: number | undefined): number[] {
  if (!step || !(step > 0) || !(max > min)) return [];
  const out: number[] = [];
  for (let k = Math.ceil(min / step - 1e-9); k <= Math.floor(max / step + 1e-9) && out.length < 1000; k++) out.push(Number((k * step).toPrecision(12)));
  return out;
}

/** The axis' own ticks as last drawn, without the typed ones laid over them; undefined for an axis without typed ticks. */
export const automaticTicks = (splits: unknown): number[] | undefined => (splits as { auto?: number[] } | undefined)?.auto;

export function applyTypedOverlay(axis: uPlot.Axis, custom: CustomTicks, scale: string, ok: (v: number) => boolean): void {
  const base = axis.splits;
  const fontPx = Number(/([\d.]+)px/.exec(typeof axis.font === "string" ? axis.font : "")?.[1] ?? 12);
  let onGrid = new Set<number>(); // typed values that are automatic ticks too: the scale's own rules count them
  const splits: Splits & { auto?: number[] } = (u, axisIdx, min, max, incr, space) => {
    const span = Math.abs(max - min);
    const inView = (v: number) => v >= Math.min(min, max) - span * 1e-9 && v <= Math.max(min, max) + span * 1e-9;
    let auto = (typeof base === "function" ? (base as Splits)(u, axisIdx, min, max, incr, space) : []).filter((v) => inView(v) && ok(v));
    // A fixed increment with fewer than two ticks in view (zoomed, or wider than the range) gives way to the automatic one.
    if (auto.length < 2 && scale === "linear") auto = multiples(min, max, incr).filter(ok);
    splits.auto = auto;
    const typed = typedInView(custom, min, max, ok).map((t) => t.at);
    onGrid = new Set(typed.filter((t) => auto.some((v) => same(t, v, span))));
    return [...typed, ...auto.filter((v) => !typed.some((t) => same(t, v, span)))].sort((a, b) => a - b);
  };
  axis.splits = splits as uPlot.Axis.Splits;
  // The scale's own rule (a log axis numbers only some ticks) judges the automatic ticks; a typed one is always kept.
  const rule = axis.filter;
  if (typeof rule === "function") {
    const filter: Filter = (u, at, axisIdx, space, incr) => {
      const view = u.scales?.[u.axes?.[axisIdx]?.scale ?? (axisIdx === 0 ? "x" : "y")];
      const mine = new Set(typedInView(custom, view?.min ?? Math.min(...at), view?.max ?? Math.max(...at), ok).map((t) => t.at));
      const auto = (v: number) => !mine.has(v) || onGrid.has(v);
      const kept = (rule as Filter)(u, at.filter(auto), axisIdx, space, incr);
      let next = 0;
      return at.map((v) => {
        const own = auto(v) ? kept[next++] : null;
        return mine.has(v) ? v : own;
      });
    };
    axis.filter = filter as uPlot.Axis["filter"];
  }
  const inner = typeof axis.values === "function" ? (axis.values as Values) : null;
  const values: Values = (u, at, axisIdx, space, incr) => {
    const key = u.axes?.[axisIdx]?.scale ?? (axisIdx === 0 ? "x" : "y");
    const view = u.scales?.[key];
    const real = at.filter((v) => v != null);
    const [min, max] = [view?.min ?? Math.min(...real), view?.max ?? Math.max(...real)];
    const typed = typedInView(custom, min, max, ok);
    const mine = at.map((v) => typed.find((t) => v != null && same(t.at, v, Math.abs(max - min))));
    const automatic = (v: number | null, i: number): v is number => v != null && (!mine[i] || onGrid.has(v));
    const auto = at.filter(automatic);
    let gap = Infinity;
    for (let i = 1; i < auto.length; i++) gap = Math.min(gap, auto[i] - auto[i - 1]);
    const own = inner ? inner(u, auto, axisIdx, space, gap > 0 && gap < Infinity ? gap : incr) : auto.map((v) => plainLabel(v));
    let next = 0;
    const out = at.map((v, i) => {
      const text = automatic(v, i) ? own[next++] : null;
      return mine[i] ? mine[i].label : text;
    });
    if (!u.valToPos) return out;
    const items = at.map((v, i) => ({ pos: v == null ? NaN : u.valToPos(v, key), text: out[i] == null ? "" : String(out[i]), typed: !!mine[i] }));
    const drop = crowdedLabels(items, fontPx, (u.axes?.[axisIdx]?.side ?? (key === "x" ? 2 : 3)) % 2 === 1);
    return out.map((t, i) => (drop.has(i) ? "" : t));
  };
  axis.values = values as uPlot.Axis["values"];
}
