// Waterfall X offset — the CANVAS half (audit "waterfall settings beyond the
// scalar offset"; FIGURE_AUTHORING_WORKFLOW_PLAN F4.2b). Origin's waterfall
// has an X offset as well as a Y one: series s slides right by s·dx, with dx
// a fraction of the x-span (`PlotView.waterfallDx`), the same units the Y half
// (`view.waterfall`, `lib/waterfallOffset.ts`) uses for the y-span.
//
// WHY A SEGMENT-CONCATENATED LAYOUT. uPlot draws every series against ONE x
// column, so a per-series x cannot be a shifted copy of it. The payload is
// laid out the way the app already draws a multi-X worksheet
// (`lib/originOverlay.ts`, `lib/quickFigureSeriesX.ts`): one x BLOCK per
// display slot holding `x + slot·step`, each column's values inside its own
// slot's block and null in every other, so a line breaks between blocks. The
// export lays its series out the same way (`calc.plot_waterfall_x`), from the
// offsets `waterfallWire` resolves — so screen and export draw the same points
// per series (`tests/fixtures/wire/waterfall_x_offset.json`).
//
// WHEN. Applied LAST, after `plotdata.composeDisplayPayload` (y offset → mask
// → overlays → selection), because every earlier layer is index-aligned to the
// dataset's rows; expanding first would misalign all of them. The slot of a
// companion column is read back off the compose order, which is fixed: the
// `base` value columns, then a greyed ghost per base column (`muted`), then
// overlays (fit/baseline/peaks/dy-dx — slot 0, unshifted, exactly as the Y
// offset leaves them), then a selection mark per preceding column
// (`selected`). Row-aligned companions keyed by display column (error bars,
// error spans, colour-by) are moved into the same blocks here too, and
// `blockRows` lets the brush map a block row back to its dataset row
// (`waterfallOffset.waterfallSourceRows`).
//
// X AUTOSCALE. `blockRows` also tells `buildOpts` to range x over the points a
// visible series draws (`uplotXRange.fullXExtents`), not the x column, which
// holds hidden series' blocks too — the domain matplotlib autoscales the export
// to. Like the Y step (its precedent), the X step is additive in data units on
// any scale; unlike it, it may be negative, so on a log X it can push points to
// x <= 0, which both renderers drop (`waterfallXDomainFixture.test.ts` pins
// every case on both sides).
//
// ZOOM. A committed zoom is in SHIFTED x while the windowed re-fetch filters
// raw x, so `usePlotPayload` widens it to every slot's raw window
// (`waterfallOffset.waterfallXFetchWindow`), and the step stays a fraction of
// the FULL-range x-span (`waterfallXSpanOf`), not the window's.
//
// LAZY. Only `Stage/useWaterfallX` imports this, dynamically and only once a
// non-zero step is set — no eager cost for a plot that never uses it.

import type uPlot from "uplot";

import type { ColorScatterSpec } from "./colorscatter";
import type { ErrorSpan } from "./errorbars";
import type { PlotPayload } from "./plotdata";
import { curveStage, place, slotsOf, type CurveOpts } from "./curveStage";
import { waterfallSpan, waterfallXApplies } from "./waterfallOffset";

export { waterfallPlan } from "./waterfallPlan"; // the Y stagger plan rides this chunk (Stage/useWaterfallX loads one lib)

type Col = (number | null)[];

export interface WaterfallXCompanions {
  errorBars: Map<number, Col>;
  errorSpans: Map<number, ErrorSpan[]>;
  colorByColumns: Map<number, ColorScatterSpec>;
}

/** Expand a COMPOSED display payload (and its row-aligned companions) into the
 *  per-slot x blocks. `base` is the number of plotted series before compose;
 *  `fraction` the view's `waterfallDx`; `xSpan` what it is a fraction of
 *  (`waterfallXSpanOf` the fetched payload — the full range even when zoomed),
 *  else this payload's own x-span. Identity (the same objects) when the step
 *  is off or there is nothing to stagger against. */
export function expandWaterfallX(
  payload: PlotPayload,
  base: number,
  fraction: number,
  companions: WaterfallXCompanions,
  xSpan?: number,
  cur?: CurveOpts, // the curves' own offsets and factors in place of the step (lib/curveStage.ts)
  meas?: readonly number[], // the block of each plotted curve: the cross sections of one measurement share one (lib/measurementSlots.ts)
): WaterfallXCompanions & { displayPayload: PlotPayload } {
  if (cur) {
    // The curves' own Y factors first (a waterfall on a log axis lifts by decades: lib/waterfallPlan.ts), then the X step on the result.
    const staged = curveStage(payload, base, companions, cur);
    return waterfallXApplies(fraction) ? expandWaterfallX(staged.displayPayload, base, fraction, staged, xSpan, undefined, meas) : staged;
  }
  const [x, ...ys] = payload.data as unknown as Col[];
  const step = fraction * (xSpan ?? waterfallSpan([x]));
  if (!waterfallXApplies(fraction) || base < 2 || !step) return { displayPayload: payload, ...companions };
  const rows = x.length;
  const slots = slotsOf(payload.series, base).map((s) => (meas?.length === base ? meas[s] : s)); // an overlay is slot 0, and so is the first curve
  const xs: Col = [];
  for (let b = 0; b < base; b++) for (const v of x) xs.push(v == null ? v : v + b * step);
  const at = <T>(col: readonly T[], key: number) => place(col, slots[key - 1] ?? 0, rows, base);
  const errorBars = new Map([...companions.errorBars].map(([k, col]): [number, Col] => [k, at(col, k)]));
  const errorSpans = new Map(
    [...companions.errorSpans].map(([k, spans]): [number, ErrorSpan[]] => [
      k,
      spans.map((s) => ({ ...s, plus: at(s.plus, k), minus: at(s.minus, k) })),
    ]),
  );
  const colorByColumns = new Map(
    [...companions.colorByColumns].map(([k, spec]): [number, ColorScatterSpec] => [k, { ...spec, z: at(spec.z, k), diam: spec.diam && at(spec.diam, k) }]),
  );
  const data = [xs, ...ys.map((col, i) => at(col, i + 1))] as unknown as uPlot.AlignedData;
  return { displayPayload: { ...payload, data, blockRows: rows, xStep: step }, errorBars, errorSpans, colorByColumns };
}
