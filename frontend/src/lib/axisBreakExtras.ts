// The uPlot half of a Y-axis break (`AxisFormat.breaks`, the Axis dialog's
// "Break" rows): turns the axis' scale into the broken one `lib/axisBreaks.ts`
// defines, gives it break-aware ticks and auto range, and draws the two
// diagonal break marks on the axis line. Split out of `lib/axisExtras.ts`
// (which calls it per axis) so each module stays one idea; loaded on demand
// with it.
//
// Only a LINEAR Y or Y2 axis breaks this way. A log or reciprocal axis keeps
// its own scale (the Axis dialog refuses the combination), and the X axis
// breaks as side-by-side panels (`lib/facet.breakPayloads`).

import type uPlot from "uplot";

import { breakAutoRange, breakBackward, breakForward, breakGap, breakTicks, type AxisBreak } from "./axisBreaks";
import { breakModel, modelAutoRange, modelBackward, modelForward, modelTicks, type RowLook } from "./axisBreakLook";
import type { CutPart } from "./axisBreakNote";
import type { ErrorSpan } from "./errorbars";
import type { DataStruct } from "./types";
import { offAutoscale } from "./overlayAutoscale";
import type { SeriesStyle } from "./seriesStyleTypes";

type ValuesFn = Extract<NonNullable<uPlot.Axis["values"]>, (...args: never[]) => unknown>;

/** What `uplotOpts.buildOpts` hands the extras beyond the axes themselves. */
export interface AxisExtrasContext {
  /** X and Y stand on each other's sides (lib/uplotOrient.ts). */
  turned?: boolean;
  /** The plot's axis box is on: its lines of a styled axis take that axis' line style (`lib/axisLinesDraw.ts`), and the box
   *  plugin itself is limited to the sides the axes do not turn off (`lib/axisFrameSides.ts`). */
  box?: boolean | uPlot.Plugin;
  /** The scales object `buildOpts` is about to return (edited in place). */
  scales: uPlot.Scales;
  /** The drawn payload: `data[0]` is x, then one column per series. */
  payload: { data: ArrayLike<ArrayLike<number | null | undefined>>; series: readonly { axis?: number; overlay?: boolean; band?: number }[]; xIsDate?: boolean | "clock" | "date"; xTimePattern?: string; yIsDate?: boolean | "clock" | "date"; yTimePattern?: string; yTimes?: Record<number, { is: true | "date" | "clock"; pattern?: string }>; labelSrc?: { data: DataStruct; x: number; y?: number } };
  /** Per axis (x, y, y2): a typed limit ranges it, so no auto range applies. */
  typed: readonly boolean[];
  /** Per axis: the typed major increment, if any. */
  steps: readonly (number | null | undefined)[];
  /** Y is ranged by a full scan of the data (a non-ascending x -- a
   *  hysteresis loop -- where uPlot's windowed min/max cannot be trusted). */
  scan: boolean;
  /** Per series: hidden (it draws nothing, so it sizes neither gap nor range). */
  hidden?: readonly boolean[];
  /** The Y2 axis has a format of its own (an inherited one carries the
   *  primary axis' breaks, which mean nothing in Y2's units). */
  y2Own: boolean;
  /** Panels sharing one y (x-break panels): the y data extent of ALL of
   *  them, so each panel's gap -- and so each panel's positions -- agree
   *  (the export sizes its one shared break the same way). */
  extent?: [number, number] | null;
  /** false: draw no break marks on this plot's y axes -- an inner x-break
   *  panel, whose y axis is panel 0's. Origin and the export mark the OUTER
   *  y axis only. */
  breakMarks?: boolean;
  /** The error bars of this plot's series, for the Y break's cut-value note (`lib/axisBreakNote.ts`). */
  errorBars?: Map<number, (number | null)[]>;
  errorSpans?: Map<number, ErrorSpan[]>;
  /** Panels sharing one y (x-break panels): what the note reads over ALL of them, set on the outer panel. */
  cutParts?: readonly CutPart[];
  /** The series styles, display order (a stacked series is read at its total by the note). */
  styles?: readonly (SeriesStyle | undefined)[];
}

/** Finite min/max of every series riding axis `on` (0 = y, 1 = y2), or null.
 *  Analysis overlays are left out as the autoscale leaves them out
 *  (lib/overlayAutoscale.ts; the export's `axis_breaks._series_values` too). */
export function seriesExtent(payload: AxisExtrasContext["payload"], on: 0 | 1, hidden?: readonly boolean[]): [number, number] | null {
  let lo = Infinity;
  let hi = -Infinity;
  const off = offAutoscale(payload.series, hidden);
  for (let s = 1; s < payload.data.length; s++) {
    if ((payload.series[s - 1]?.axis ?? 0) !== on || hidden?.[s - 1] || off[s - 1]) continue;
    const col = payload.data[s];
    for (let r = 0; r < col.length; r++) {
      const v = col[r];
      if (v != null && Number.isFinite(v)) {
        if (v < lo) lo = v;
        if (v > hi) hi = v;
      }
    }
  }
  return hi >= lo ? [lo, hi] : null;
}

/** The x of every DRAWN row: a finite x where some visible, non-analysis series has a finite y (twin of
 *  `calc/axis_x_breaks.drawn_x`, pinned by `tests/fixtures/wire/axis_break_look.json`). */
export function drawnXs(ctx: Pick<AxisExtrasContext, "payload" | "hidden">): number[] {
  const { data, series } = ctx.payload;
  const xs = data[0];
  const out: number[] = [];
  for (let r = 0; r < xs.length; r++) {
    const x = xs[r];
    if (x == null || !Number.isFinite(x)) continue;
    for (let s = 1; s < data.length; s++) {
      const y = data[s][r];
      if (!ctx.hidden?.[s - 1] && !series[s - 1]?.overlay && y != null && Number.isFinite(y)) {
        out.push(x);
        break;
      }
    }
  }
  return out;
}

/** Min/max of the drawn rows' x, or null: the extent that sizes a broken X axis' gap and shares. */
export function xExtent(ctx: Pick<AxisExtrasContext, "payload" | "hidden">): [number, number] | null {
  const xs = drawnXs(ctx);
  if (!xs.length) return null;
  let lo = Infinity;
  let hi = -Infinity;
  for (const x of xs) {
    if (x < lo) lo = x;
    if (x > hi) hi = x;
  }
  return [lo, hi];
}

/** Why a broken X axis (`breakLook.one`) cannot be drawn on this plot, or null when it can: the canvas draws it for a
 *  numeric, uncategorised x on a linear scale, bars not horizontal. (A loop or an x not in ascending order is drawn:
 *  the break is a monotone map of x, so the points keep their order.) */
export function xBreakRefusal(scale: string, ctx: AxisExtrasContext | undefined): string | null {
  if (!ctx) return null;
  if (scale !== "linear") return "x is not on a linear scale";
  if (ctx.styles?.some((st) => st?.bars === "horizontal")) return "the bars are horizontal";
  if (ctx.scales.x?.time) return "x is a date or time";
  if ((ctx.payload as { xCategories?: unknown }).xCategories) return "x is categorical";
  return null;
}

/** The breaks axis `idx` (0 = x, 1 = y, 2 = y2) actually draws, or null: x only when it is `one` axis and
 *  `xBreakRefusal` finds no reason against it, none off a linear scale, none inherited by y2. */
export function activeBreaks(
  idx: number,
  breaks: readonly AxisBreak[] | undefined,
  scale: string,
  ctx: AxisExtrasContext | undefined,
  one = false,
): readonly AxisBreak[] | null {
  if (!ctx || !breaks?.length || scale !== "linear") return null;
  if (idx === 0) return one && !xBreakRefusal(scale, ctx) ? breaks : null;
  if (idx === 2 && !ctx.y2Own) return null;
  return breaks;
}

/** Make `axis` (and its scale in `ctx.scales`) a broken axis. */
export function applyAxisBreaks(axis: uPlot.Axis, idx: number, breaks: readonly AxisBreak[], ctx: AxisExtrasContext, rows: readonly (RowLook | undefined)[] = []): void {
  const key = axis.scale ?? (idx ? "y" : "x");
  const extent = idx === 0 ? xExtent(ctx) : (idx === 1 ? ctx.extent : null) ?? seriesExtent(ctx.payload, idx === 2 ? 1 : 0, ctx.hidden);
  // Typed gap / share / own step (`lib/axisBreakLook.ts`); none typed = today's look, byte for byte. A broken X axis always
  // runs through the model (the export's hit-map reports it as knots).
  const model = rows?.some(Boolean) || idx === 0 ? breakModel(breaks, rows, extent?.[0] ?? 0, extent?.[1] ?? 0) : null;
  const gap = extent ? breakGap(breaks, extent[0], extent[1]) : breakGap(breaks, 0, 0);
  const scale: uPlot.Scale = {
    ...ctx.scales[key],
    distr: 100,
    fwd: model ? (v: number) => modelForward(v, model) : (v: number) => breakForward(v, breaks, gap),
    bwd: model ? (p: number) => modelBackward(p, model) : (p: number) => breakBackward(p, breaks, gap),
  };
  if (!ctx.typed[idx] && idx > 0) {
    scale.range = (_u, dataMin, dataMax) => {
      const [lo, hi] = ctx.scan && extent ? extent : [dataMin, dataMax];
      if (lo == null || hi == null) return [null, null] as unknown as uPlot.Range.MinMax;
      return model ? modelAutoRange(lo, hi, model) : breakAutoRange(lo, hi, breaks);
    };
  }
  ctx.scales[key] = scale;
  const step = ctx.steps[idx];
  axis.splits = (_u, _i, min, max) => (model ? modelTicks(min, max, model, step) : breakTicks(min, max, breaks, step));
  // Every split gets its label. uPlot's default label filter for any scale
  // with distr >= 3 is the LOG one (it keeps 1/2/5 x 10^n), and a custom
  // scale is distr 100: in the live check a 0..6 | 996..1008 axis labelled
  // only "2" and "1,000".."1,008".
  axis.filter = (_u, splits) => splits;
  if (typeof axis.values === "function") {
    // The formatter sizes its decimals from the tick increment; hand it the
    // increment of the ticks actually drawn, not uPlot's own (found for the
    // unbroken span).
    const inner = axis.values as ValuesFn;
    axis.values = (u, splits, axisIdx, space, incr) => {
      let drawn = incr;
      for (let i = 1; i < splits.length; i++) drawn = i === 1 ? splits[1] - splits[0] : Math.min(drawn, splits[i] - splits[i - 1]);
      return inner(u, splits, axisIdx, space, drawn > 0 ? drawn : incr);
    };
  }
}

/** Is `v` strictly inside one of `breaks`? (No tick, major or minor, there.) */
export const insideBreak = (v: number, breaks: readonly AxisBreak[]): boolean => breaks.some(([lo, hi]) => v > lo && v < hi);

/** The two diagonal break marks at each break, across the axis line at
 *  `edge` (canvas px): one at the lower edge of the gap, one at the upper. */
export function drawBreakMarks(u: uPlot, key: string, edge: number, breaks: readonly AxisBreak[], pr: number, horizontal = false): void {
  const { ctx } = u;
  const half = 5 * pr;
  const rise = 2.5 * pr;
  ctx.save();
  ctx.lineWidth = 1.25 * pr;
  for (const [lo, hi] of breaks) {
    for (const v of [lo, hi]) {
      const p = u.valToPos(v, key, true);
      if (!Number.isFinite(p)) continue;
      ctx.beginPath();
      // A vertical axis' marks slope up to the right; a horizontal axis' marks lean the same way across the line.
      ctx.moveTo(horizontal ? p - rise : edge - half, horizontal ? edge + half : p + rise);
      ctx.lineTo(horizontal ? p + rise : edge + half, horizontal ? edge - half : p - rise);
      ctx.stroke();
    }
  }
  ctx.restore();
}
