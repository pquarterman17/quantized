// The rules of the fill baseline, the 100 % stack and the side-by-side bars (wave 52, `curve-fills`), as pure functions. Lazy (the
// marks chunk). The export is `calc/figure_bar_kinds.py`; `tests/fixtures/wire/bar_kinds.json` pins that both read the same numbers.
// A saved value is validated where it is read: a bad one is read as absent.

import type { SeriesStyle } from "./seriesStyleTypes";
import { cleanLookKeys } from "./barLook";

export const PERCENT_TITLE = "Share of total (%)";
export const PERCENT_LIM: [number, number] = [0, 100];

type Col = readonly (number | null | undefined)[];
type Styles = readonly (SeriesStyle | undefined)[] | undefined;
const fin = (v: number | null | undefined): v is number => v != null && Number.isFinite(v);

/** The fill baseline a style asks for: `"axis"`, a finite number, or undefined (zero). */
export const cleanFillBase = (v: unknown): "axis" | number | undefined =>
  v === "axis" ? "axis" : typeof v === "number" && Number.isFinite(v) ? v : undefined;

/** Where the area ends, in data units: the bottom of the axis (`scaleMin`) for `"axis"`, and for a value at or below zero on a log axis,
 *  which cannot be drawn (`why` then says so). */
export function fillBottom(base: "axis" | number, log: boolean, scaleMin: number): { to: number; why?: string } {
  if (base === "axis") return { to: scaleMin };
  if (log && base <= 0) return { to: scaleMin, why: "A baseline at or below zero cannot be drawn on a log axis: the fill runs down to the bottom of the axis." };
  return { to: base };
}

/** The uPlot data columns (1-based) of EVERY stacked series on display series `i`'s Y axis (those above it too). */
export function stackedAll(styles: Styles, axes: readonly (number | undefined)[], i: number): number[] {
  const out: number[] = [];
  styles?.forEach((s, j) => { if (s?.stack && (axes[j] ?? 0) === (axes[i] ?? 0)) out.push(j + 1); });
  return out;
}

/** The Y axes (0 = Y, 1 = Y2 ...) whose stack is drawn as shares: one flagged stacked series makes its axis a share. */
export function percentAxes(styles: Styles, axes: readonly (number | undefined)[]): Set<number> {
  const out = new Set<number>();
  styles?.forEach((s, i) => { if (s?.stack && s.stackPercent && (axes[i] ?? 0) <= 1) out.add(axes[i] ?? 0); });
  return out;
}

/** The share of one row's stack: `[low, high]` in percent for the series in column `own` that sits on the columns `below`, over `all` the
 *  stacked columns; null where no share is defined (a negative value, a sum of zero, or no value of its own). The export's
 *  `percent_shares` is the same rule. */
export function percentShare(data: readonly Col[], all: readonly number[], below: readonly number[], own: number, r: number): [number, number] | null {
  let sum = 0;
  for (const c of all) {
    const v = data[c]?.[r];
    if (!fin(v)) continue;
    if (v < 0) return null;
    sum += v;
  }
  const mine = data[own]?.[r];
  if (!(sum > 0) || !fin(mine)) return null;
  let base = 0;
  for (const c of below) { const v = data[c]?.[r]; if (fin(v)) base += v; }
  return [(100 * base) / sum, (100 * (base + mine)) / sum];
}

/** A side-by-side bar's place inside the slot, as shares of the slot: its width and the offset of its centre from the X. */
export function sideGeometry(count: number, index: number, gap: number, share: number): { width: number; offset: number } {
  const width = share / (count + (count - 1) * gap);
  return { width, offset: (index - (count - 1) / 2) * width * (1 + gap) };
}

/** Is display series `i` a member of the side-by-side group (a plain vertical or horizontal bar: not stacked, floating or a histogram)? */
const member = (s: SeriesStyle | undefined): boolean => !!s && s.barSide === true && !!s.bars && !s.stack && !s.float && !s.hist;

/** The display series of `i`'s side-by-side group on its Y axis (itself included), or null when it is alone or not a member. */
export function sideMembers(styles: Styles, axes: readonly (number | undefined)[], i: number): number[] | null {
  if (!member(styles?.[i])) return null;
  const ids = (styles ?? []).map((s, j) => (member(s) && (axes[j] ?? 0) === (axes[i] ?? 0) ? j : -1)).filter((j) => j >= 0);
  return ids.length < 2 ? null : ids;
}

/** Display series `i`'s place among the group's DRAWN members (`shown`: those not hidden from the legend, as the export, which is not sent a
 *  hidden curve): the group closes up over a hidden one. Its width and gap are the first drawn member's. Null: alone, so a plain bar. */
export function sideGroup(styles: Styles, members: readonly number[], shown: readonly number[], i: number): { count: number; index: number; gap: number; share: number } | null {
  const ids = members.filter((j) => shown.includes(j));
  if (ids.length < 2 || !ids.includes(i)) return null;
  const share = cleanLookKeys(styles![ids[0]]).barWidth ?? 0.6;
  const gap = styles![ids[0]]!.barGap;
  return { count: ids.length, index: ids.indexOf(i), gap: typeof gap === "number" && gap >= 0 && gap <= 1 ? gap : 0, share };
}
