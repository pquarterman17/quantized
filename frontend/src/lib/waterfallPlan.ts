// The waterfall's Y stagger as the canvas draws it, loaded lazily (Stage/useWaterfallX) with the measurement rule it needs
// (lib/measurementSlots.ts). Curve k is lifted by the step of its SLOT, so the cross sections of one measurement share a step.
//
// LINEAR axis: the step is `fraction` of the span of the linear curves, ADDED (`value + slot * step`), exactly as before.
// LOG axis (owner decision 2026-12-22): an added step flattens the upper curves, so a curve on a log axis is MULTIPLIED instead: the step is
// `fraction` of the span in DECADES (log10 max - log10 min over the positive values of the log curves) and curve k is drawn at
// `value * 10^(slot * step)`, a rigid shift on the log axis, its shape intact. Each curve follows the axis it is on (left or right scale): with
// one log and one linear axis, the log curves step by decades and the linear ones by the additive step, each from its own span, on shared
// slots. The multiplier is a curve's own Y factor (lib/curveOffsets.ts `yFactor`, drawn by lib/curveStage.ts and exported as `curve_offsets`),
// so error bars, the cursor read-out and the export take it from the path they already have. No positive value, or one value alone, is a span
// of 0: no step. The export wire asks the same functions on the same columns, so screen and file cannot disagree. Pure.

import type uPlot from "uplot";

import { yLogOf } from "./curveOffsets";
import { channelSlots } from "./measurementSlots";
import type { PlotPayload } from "./plotdata";
import type { SeriesStyle } from "./seriesStyleTypes";
import type { DataStruct } from "./types";
import { waterfallApplies, waterfallSpan } from "./waterfallOffset";

type Col = readonly (number | null)[];

/** The span of `cols` in decades: log10(max / min) over their positive finite values; 0 when there are none or one value alone. */
export function decadeSpan(cols: readonly Col[]): number {
  let lo = Infinity;
  let hi = -Infinity;
  for (const col of cols) {
    for (const v of col) {
      if (v == null || !(v > 0) || !Number.isFinite(v)) continue;
      if (v < lo) lo = v;
      if (v > hi) hi = v;
    }
  }
  return hi > lo ? Math.log10(hi) - Math.log10(lo) : 0;
}

/** The two spans a waterfall is a fraction of over `cols` (value columns, x excluded): the linear curves' (data units) and the log curves' (decades). */
export function waterfallSpans(cols: readonly Col[], logs: readonly boolean[]): { lin: number; dec: number } {
  const of = (want: boolean) => cols.filter((_, i) => !!logs[i] === want);
  const lin = of(false);
  return { lin: lin.length ? waterfallSpan(lin) : 0, dec: decadeSpan(of(true)) };
}

export interface WaterfallPlan {
  /** The slot of each plotted curve. */
  slots: number[];
  /** The Y stagger of a fetched payload (what `composeDisplayPayload` runs first): the additive lift of the linear curves. */
  stagger: (payload: PlotPayload) => PlotPayload;
  /** The decade lift of the log curves as each curve's own Y factor (`yFactor`, keyed by channel), or absent when none is lifted. */
  styles?: Record<number, SeriesStyle>;
}

/** What a plan needs of the view: the axes the curves are on. */
export interface PlanScales {
  yScale: string;
  y2Scale?: string | null;
  y2Keys: readonly number[] | null;
}

declare module "./plotdata" {
  interface PlotPayload {
    /** Per data column (0 = x): its waterfall slot. The legend lists the rows highest slot first. */
    slotRank?: number[];
    /** The spans this payload was staggered from (the step is the waterfall fraction of each): linear curves in data units, log curves in decades. */
    wfSpans?: { lin: number; dec: number };
  }
}

export function waterfallPlan(a: { data: DataStruct; payload: PlotPayload | null; plotted: readonly number[]; fraction: number; scales: PlanScales }): WaterfallPlan {
  const { data, plotted, fraction } = a;
  const slots = channelSlots(data, plotted);
  const cols = ((a.payload?.data ?? []) as unknown as Col[]).slice(1);
  const fits = cols.length === plotted.length; // else the columns are not the plotted curves: one linear step per curve, as always
  const logs = fits ? plotted.map((ch) => yLogOf(a.scales, ch)) : [];
  const spans = waterfallApplies(fraction) && cols.length > 1 ? waterfallSpans(cols, logs) : { lin: 0, dec: 0 };
  const step = fraction * spans.lin;
  const factors = plotted.map((_, i) => (logs[i] && spans.dec ? 10 ** (slots[i] * fraction * spans.dec) : 1));
  return {
    slots,
    stagger: (payload) => {
      if (!waterfallApplies(fraction) || payload.data.length <= 2) return payload;
      const cs = payload.data as unknown as (number | null)[][];
      const lift = (s: number): number => (logs[s - 1] ? 0 : (fits ? slots[s - 1] : s - 1) * step);
      const data = cs.map((col, s) => (s === 0 || !lift(s) ? col : col.map((v) => (v == null ? v : v + lift(s)))));
      return { ...payload, data: data as unknown as uPlot.AlignedData, yShift: cs.map((_, s) => (s && lift(s))), slotRank: cs.map((_, s) => (s && fits ? slots[s - 1] : s && s - 1)), wfSpans: spans };
    },
    ...(factors.some((f) => f !== 1) ? { styles: Object.fromEntries(plotted.flatMap((ch, i) => (factors[i] !== 1 ? [[ch, { yFactor: factors[i] }]] : []))) } : {}),
  };
}
