// An offset and a factor per curve, in X and in Y (wave 53, Origin's Offset tab): curve c is DRAWN at `v * factor + offset`, and on a log axis
// at `v * factor * 10^offset` (the offset is a number of decades). The data never change: the cursor, point labels, fits, statistics and "export
// plotted data" read the true values; the screen takes the shift back off (`PlotSeriesSpec.aff`, `PlotPayload.xAff`).
//
// ONE resolved object: `curveAff` (below) turns a style's fields into `[factor, shift]` per axis -- the log axis folded into the factor,
// the shift 0 -- and BOTH the canvas (lib/curveStage.ts) and the export wire below read it, so the two pictures apply one map
// (`tests/fixtures/wire/curve_offsets.json`, pinned by a vitest and a pytest). Who is in charge: a waterfall (either step) or a group/encoding/
// stack/polar/stat view takes the whole feature away; the SIMS `logOffset` of a curve replaces that curve's Y part; a per-series-X sheet has no
// X part. Analysis overlays follow their curve in Y and are not drawn when a curve has an X part (their X block is not known).

import { MAX_DECADES, logOffsetDecades, overlayDecades } from "./logOffset";
import { firstVisiblePlottedChannel } from "./quickfit";
import type { OverlayBinding } from "./types";
import { exportLogOffsetsApply } from "./logOffsetWire";
import type { CycleView } from "./seriesStyleCycle";
import type { SeriesStyle } from "./types";
import { waterfallXApplies } from "./waterfallOffset";

/** One axis of a curve drawn at `v * f + o`: `[f, o]`. A log axis reads the offset as DECADES (`f * 10^offset`, shift 0), a linear one in data units;
 *  a saved value that is not finite, a zero factor or an offset out of range is no value (a `.dwk` is user-editable JSON). */
export function curveAff(offset: unknown, factor: unknown, log: boolean): [number, number] {
  const f = typeof factor === "number" && Number.isFinite(factor) && factor ? factor : 1;
  const o = typeof offset === "number" && Math.abs(offset) <= (log ? MAX_DECADES : 1e15) ? offset : 0;
  return log ? [f * 10 ** o, 0] : [f, o];
}

export interface CurveOffsetWire {
  x_offset?: number;
  x_factor?: number;
  y_offset?: number;
  y_factor?: number;
}

type Styles = Readonly<Record<number, SeriesStyle | undefined>>;
export interface CurveWireView {
  seriesStyles: Styles;
  waterfall: number;
  waterfallDx: number;
  xScale: string;
  yScale: string;
  y2Scale?: string | null;
  y2Keys: readonly number[] | null;
  /** The affine of a curve flagged `topX` (lib/topXCurves.ts), where the top axis takes curves. */
  topAff?: readonly [number, number] | null;
}

/** Why a curve's own offset does not apply, or null: the popup says it, the wire stays silent. */
export function offsetInCharge(v: { waterfall: number; waterfallDx: number }, style: SeriesStyle | undefined): "the waterfall" | "the decade offset" | null {
  if (v.waterfall !== 0 || v.waterfallDx !== 0) return "the waterfall";
  return logOffsetDecades(style?.logOffset) ? "the decade offset" : null;
}

export const yLogOf = (v: Pick<CurveWireView, "yScale" | "y2Scale" | "y2Keys">, ch: number): boolean => (v.y2Keys?.includes(ch) ? (v.y2Scale ?? v.yScale) : v.yScale) === "log";

/** The Y map an analysis overlay moves with: its bound curve's (the SIMS decade offset where that is set, else the curve's own part). */
export function overlayAffine(
  binding: OverlayBinding | null | undefined,
  v: CurveWireView,
  plotted: readonly number[],
  hidden: readonly number[],
): [number, number] {
  const ch = overlayDecades(binding, (c) => c + 1, () => firstVisiblePlottedChannel(plotted, (c) => hidden.includes(c))) - 1;
  if (ch < 0) return [1, 0];
  const k = logOffsetDecades(v.seriesStyles[ch]?.logOffset);
  return k ? [10 ** k, 0] : curveAff(v.seriesStyles[ch]?.yOffset, v.seriesStyles[ch]?.yFactor, yLogOf(v, ch));
}

/** A vector curve (arrows) reads its END columns raw, so a shifted start with an unshifted end would be a wrong arrow: it takes no offset. */
export const ownsEnds = (s: SeriesStyle | undefined): boolean => !!s?.vectors;

/** Is any of `channels` filled against another column (`fill: {vs}`)? The other column is read raw, in its own X block: no X part then. */
export const fillsBetween = (styles: Styles, channels: readonly number[]): boolean =>
  channels.some((ch) => typeof styles[ch]?.fill === "object");

/** The wire entry of one curve: only the parts that change something. */
export function curveEntry(v: CurveWireView, ch: number, xOn: boolean): CurveOffsetWire {
  const s = v.seriesStyles[ch];
  if (ownsEnds(s)) return {};
  const [xf, xo] = xOn ? (s?.topX && v.topAff ? v.topAff : curveAff(s?.xOffset, s?.xFactor, v.xScale === "log")) : [1, 0];
  const [yf, yo] = logOffsetDecades(s?.logOffset) ? [1, 0] : curveAff(s?.yOffset, s?.yFactor, yLogOf(v, ch));
  return { ...(xf !== 1 ? { x_factor: xf } : {}), ...(xo ? { x_offset: xo } : {}), ...(yf !== 1 ? { y_factor: yf } : {}), ...(yo ? { y_offset: yo } : {}) };
}

/** Does any of `channels` carry an X part the canvas lays out in blocks (so an analysis overlay is not drawn)? */
export function curveXOn(v: CurveWireView, channels: readonly number[]): boolean {
  return channels.some((ch) => {
    const e = curveEntry(v, ch, !v.y2Keys?.length && !fillsBetween(v.seriesStyles, channels));
    return e.x_factor !== undefined || e.x_offset !== undefined;
  });
}

/** `curve_offsets`, aligned to the plotted channels (`y_keys`), or no field. `perSeriesX`: the sheet is drawn per-series-X (no X part). */
export function curveOffsetWire(a: {
  plotted: readonly number[];
  view: CurveWireView;
  cycle: CycleView;
  groupCol: number | null;
  perSeriesX: boolean;
}): { curve_offsets?: CurveOffsetWire[] } {
  if (!exportLogOffsetsApply({ ...a.cycle, waterfall: a.view.waterfall }, a.groupCol)) return {};
  const xOn = !a.perSeriesX && !waterfallXApplies(a.view.waterfallDx) && !a.view.y2Keys?.length && !fillsBetween(a.view.seriesStyles, a.plotted);
  const list = a.plotted.map((ch) => curveEntry(a.view, ch, xOn));
  return list.some((e) => Object.keys(e).length) ? { curve_offsets: list } : {};
}

/** The reason a curve's own offset cannot apply to the whole view, or null (the popup disables its fields WITH it). */
export function offsetViewRefusal(v: {
  groupKey: number | null;
  facetKey: number | null;
  stackMode: boolean;
  polarMode: boolean;
  statMode: boolean;
}): string | null {
  if (v.groupKey !== null) return "A grouped plot draws one curve per level: offsets need the plain overlay.";
  if (v.facetKey !== null) return "A facet grid draws its own panels: offsets need the plain overlay.";
  if (v.stackMode || v.polarMode || v.statMode) return "This plot type draws no offset curves.";
  return null;
}

/** The reason the X part (offset, factor) cannot apply, or null: a second Y axis cannot take a per-curve X. */
export const xPartRefusal = (y2Keys: readonly number[] | null): string | null =>
  y2Keys?.length ? "An X offset needs one Y axis: a second Y axis cannot take a per-curve X." : null;
