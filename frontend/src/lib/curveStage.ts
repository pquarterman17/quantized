// The canvas half of "an offset and a factor per curve" (lib/curveOffsets.ts), a lazy stage run LAST over the composed display payload and its
// row-aligned companions -- the same seam as the waterfall's X step (Stage/useWaterfallX, lib/waterfallX.ts), which loads this chunk.
//
// Y: every column the compose built from curve c -- the curve itself, its greyed "excluded" ghost, its selection mark and its analysis overlays
// (fit, baseline, peaks, dy/dx, each by its own binding) -- is drawn at `v * f + o`; `PlotSeriesSpec.aff` records it so the cursor read-out and
// the region statistics take it back off. Error whiskers scale by |f| (a flipped curve swaps its plus and minus).
// X: one x block per curve holding `x * f + o` (lib/waterfallX.ts's layout; `PlotPayload.xAff` for the read-out). An analysis overlay has no known
// X block, so with any X part the overlay columns are blanked rather than drawn in the wrong place.
// The data never change; nothing here runs unless a curve holds a part (`curveOffsetSet.hasCurveOffset`, asked by the caller).

import type uPlot from "uplot";

import type { ColorScatterSpec } from "./colorscatter";
import { curveAff, fillsBetween, ownsEnds, yLogOf } from "./curveOffsets";
import type { ErrorSpan } from "./errorbars";
import { logOffsetDecades } from "./logOffset";
import type { PlotPayload, PlotSeriesSpec } from "./plotdata";
import { firstVisiblePlottedChannel } from "./quickfit";
import type { OverlayBinding, SeriesStyle } from "./types";
import type { WaterfallXCompanions } from "./waterfallX";

type Col = (number | null)[];
type Aff = [number, number];
const ID: Aff = [1, 0];
const on = (a: Aff): boolean => a[0] !== 1 || a[1] !== 0;

// The two fields the stage adds (kept here so lib/plotdata.ts, a pinned module, does not grow).
declare module "./plotdata" {
  interface PlotSeriesSpec {
    /** Drawn at `v * aff[0] + aff[1]` (a curve's own Y offset and factor); the cursor read-out and the region statistics take it back off. */
    aff?: [number, number];
  }
  interface PlotPayload {
    /** Per x block (`blockRows`): drawn at `x * [0] + [1]`; the cursor read-out takes it back off. */
    xAff?: [number, number][];
    /** Per x block: the curve reads its X on the top X axis (the cursor read-out names that axis). */
    xTop?: boolean[];
  }
}

/** Fields of `usePlotPayload`'s params (spread whole by the caller) plus the plotted channels and the placed overlays. */
export interface CurveOpts {
  seriesStyles: Readonly<Record<number, SeriesStyle | undefined>>;
  plotted: readonly number[];
  xScale: string;
  yScale: string;
  y2Scale?: string | null;
  y2Keys: readonly number[] | null;
  /** The affine a curve flagged `topX` is drawn at (lib/topXCurves.ts), or absent where the top axis takes no curves. */
  topAff?: [number, number];
  overlays: Record<"fitOverlay" | "baselineOverlay" | "peakOverlay" | "derivOverlay", { binding?: OverlayBinding | null } | null>;
}

/** The display slot of every value column (index 0 = data column 1). */
export function slotsOf(series: readonly PlotSeriesSpec[], base: number): number[] {
  const firstMark = series.findIndex((s) => s.selected);
  const out: number[] = [];
  series.forEach((s, i) => {
    if (i < base) out.push(i);
    else if (s.selected && firstMark >= 0) out.push(out[i - firstMark] ?? 0);
    else out.push(s.muted && i < 2 * base ? i - base : 0);
  });
  return out;
}

/** `col` (row-aligned, `rows` long) inside block `slot` of `blocks` blocks. */
export function place<T>(col: readonly T[], slot: number, rows: number, blocks: number): (T | null)[] {
  const out: (T | null)[] = new Array<T | null>(rows * blocks).fill(null);
  for (let r = 0; r < rows && r < col.length; r++) out[slot * rows + r] = col[r];
  return out;
}

/** Which curve (dataset channel) each display column was built from: null = none (an overlay bound to no curve). */
function sources(payload: PlotPayload, base: number, cur: CurveOpts): (number | null)[] {
  const { series } = payload;
  const mark = series.findIndex((s) => s.selected);
  const out: (number | null)[] = [];
  let kind: keyof CurveOpts["overlays"] = "fitOverlay";
  series.forEach((s, i) => {
    if (i < base) return void out.push(cur.plotted[i] ?? null);
    if (s.selected && mark >= 0) return void out.push(out[i - mark] ?? null);
    if (s.muted && i < 2 * base) return void out.push(out[i - base] ?? null);
    if (s.band === undefined) kind = s.label === "fit" ? "fitOverlay" : s.label === "baseline" ? "baselineOverlay" : s.label === "peaks" ? "peakOverlay" : "derivOverlay";
    const b = cur.overlays[kind]?.binding;
    out.push(b ? (b.yKey < 0 ? null : b.yKey) : firstVisiblePlottedChannel(cur.plotted, () => false));
  });
  return out;
}

export function curveStage(
  payload: PlotPayload,
  base: number,
  companions: WaterfallXCompanions,
  cur: CurveOpts,
): WaterfallXCompanions & { displayPayload: PlotPayload } {
  const [x, ...ys] = payload.data as unknown as Col[];
  const yOf = (ch: number | null): Aff => {
    const s = ch === null ? undefined : cur.seriesStyles[ch];
    return ch === null || ownsEnds(s) || logOffsetDecades(s?.logOffset) ? ID : curveAff(s?.yOffset, s?.yFactor, yLogOf(cur, ch));
  };
  const src = sources(payload, base, cur);
  const yAff = src.map(yOf);
  const xAffs: Aff[] = Array.from({ length: base }, (_, b) => {
    const s = cur.seriesStyles[cur.plotted[b]];
    if (s?.topX && cur.topAff && !cur.y2Keys?.length) return cur.topAff;
    return cur.y2Keys?.length || ownsEnds(s) || fillsBetween(cur.seriesStyles, cur.plotted) ? ID : curveAff(s?.xOffset, s?.xFactor, cur.xScale === "log"); // no X part with a second Y axis (the export cannot range x for it)
  });
  const withX = (base > 1 || !!cur.topAff) && xAffs.some(on);
  if (!yAff.some(on) && !withX) return { displayPayload: payload, ...companions };

  const mapped = ys.map((col, i): Col => (on(yAff[i]) ? col.map((v) => (v == null ? v : v * yAff[i][0] + yAff[i][1])) : col));
  const series = payload.series.map((s, i) => (on(yAff[i]) ? { ...s, aff: yAff[i] } : s));
  // A whisker keeps its length times |factor|; a flipped curve (negative factor) swaps its plus and minus.
  const mag = (c: Col, f: number): Col => (Math.abs(f) === 1 ? c : c.map((v) => (v == null ? v : v * Math.abs(f))));
  const errorBars = new Map([...companions.errorBars].map(([k, c]): [number, Col] => [k, mag(c, (yAff[k - 1] ?? ID)[0])]));
  const slots = slotsOf(payload.series, base);
  const spanF = (k: number, axis: "x" | "y"): number => (axis === "y" ? (yAff[k - 1] ?? ID)[0] : xAffs[slots[k - 1] ?? 0][0]);
  const errorSpans = new Map(
    [...companions.errorSpans].map(([k, list]): [number, ErrorSpan[]] => [
      k,
      list.map((s) => {
        const f = spanF(k, s.axis);
        return { ...s, plus: mag(f < 0 ? s.minus : s.plus, f), minus: mag(f < 0 ? s.plus : s.minus, f) };
      }),
    ]),
  );
  if (!withX) {
    const data = [x, ...mapped] as unknown as uPlot.AlignedData;
    return { displayPayload: { ...payload, data, series }, errorBars, errorSpans, colorByColumns: companions.colorByColumns };
  }

  const rows = x.length;
  const xs: Col = [];
  for (let b = 0; b < base; b++) for (const v of x) xs.push(v == null ? v : v * xAffs[b][0] + xAffs[b][1]);
  const at = <T>(col: readonly T[], key: number) => place(col, slots[key - 1] ?? 0, rows, base);
  const blank = (i: number) => payload.series[i].overlay || payload.series[i].band !== undefined;
  const data = [xs, ...mapped.map((c, i) => (blank(i) ? new Array<null>(rows * base).fill(null) : at(c, i + 1)))] as unknown as uPlot.AlignedData;
  const colorByColumns = new Map(
    [...companions.colorByColumns].map(([k, spec]): [number, ColorScatterSpec] => [k, { ...spec, z: at(spec.z, k), diam: spec.diam && at(spec.diam, k) }]),
  );
  return {
    displayPayload: { ...payload, data, series, blockRows: rows, xAff: xAffs, ...(cur.topAff ? { xTop: Array.from({ length: base }, (_, b) => !!cur.seriesStyles[cur.plotted[b]]?.topX) } : {}) },
    errorBars: new Map([...errorBars].map(([k, c]): [number, Col] => [k, at(c, k)])),
    errorSpans: new Map([...errorSpans].map(([k, l]): [number, ErrorSpan[]] => [k, l.map((s) => ({ ...s, plus: at(s.plus, k), minus: at(s.minus, k) }))])),
    colorByColumns,
  };
}
