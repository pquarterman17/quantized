// Curves drawn against the SECOND (top) X axis (item 54, P31 kind b): a curve flagged `SeriesStyle.topX` reads its X values on the top axis'
// own scale. The top axis is the linear map `top = factor * x + shift` of the bottom axis (`AxisFormat.top`, kind "linear", `own: true`), so
// zoom and pan move both scales by the same fraction of the frame by construction. A flagged curve is DRAWN at the bottom coordinate
// `(value - shift) / factor`: the same per-curve X affine the Offset tab uses (lib/curveOffsets.ts), read by the canvas (lib/curveStage.ts) and
// the export wire (`curve_offsets`) from this ONE resolved pair. The data never change; the cursor, fits and statistics keep the true values.
// Where the map cannot apply, `topXRefusal` says why (the controls show it) and a flagged curve is drawn on the bottom axis as before.

import type { AxisFormat } from "./axisFormat";
import type { SeriesStyle } from "./seriesStyleTypes";

export interface TopXView {
  xFmt: AxisFormat;
  xScale: string;
  y2Keys: readonly number[] | null;
  waterfall: number;
  waterfallDx?: number;
  stackMode: boolean;
  polarMode: boolean;
  statMode: boolean;
  exchangeXY: boolean;
  groupKey: number | null;
  facetKey: number | null;
}

/** Why curves cannot be drawn against a top X axis in this view, as a key (`lib/topXReasons.ts` words it; the eager canvas only needs "is it null"). */
export type TopXBlock = "range" | "y2" | "off" | "zero" | "log" | "break" | "date" | "exchange" | "waterfall" | "type" | "group";

export function topXBlock(v: TopXView): TopXBlock | null {
  const t = v.xFmt.top;
  if (!t?.own || t.kind !== "linear") return "off";
  if (t.rangeFrom !== undefined || t.rangeTo !== undefined) return "range"; // a range resolved at draw time: the curves would chase the autoscale they move
  if (!t.factor) return "zero";
  if (v.xScale !== "linear" && !(v.xScale === "log" && !t.shift && t.factor > 0)) return "log"; // a log bottom axis takes a plain factor: x = value / factor
  if (v.xFmt.breaks?.length || v.xFmt.breakLook?.one) return "break";
  if (/date|time/.test(v.xFmt.mode)) return "date";
  if (v.exchangeXY) return "exchange";
  if (v.y2Keys?.length) return "y2";
  if (v.waterfall !== 0 || v.waterfallDx) return "waterfall";
  if (v.stackMode || v.polarMode || v.statMode) return "type";
  return v.groupKey !== null || v.facetKey !== null ? "group" : null;
}

/** The affine `[factor, offset]` a flagged curve is drawn at (`x * factor + offset`), or null where the top axis takes no curves. */
export function topXAff(v: TopXView): [number, number] | null {
  if (topXBlock(v) !== null) return null;
  const { factor = 1, shift = 0 } = v.xFmt.top!; // finite and non-zero: the sanitizer and `topXBlock` ("zero") see to it
  return [1 / factor, -shift / factor];
}

/** What a view does with flagged curves: the affine where the top axis takes them, and `alone` where the plot type draws each curve on an axis
 *  of its own (stack, polar, statistics), so the flag has nothing to say there. */
export interface TopXPlan {
  aff: [number, number] | null;
  alone: boolean;
}
export const topXPlan = (v: TopXView): TopXPlan => ({ aff: topXAff(v), alone: topXBlock(v) === "type" });

/** The curves flagged `topX` that this drawing cannot place on the top axis: they are LEFT OUT (hidden, with a note), never drawn at their raw X
 *  against the bottom axis (a wrong value). `placed`: the caller's own gate (no per-series-X blocks, offsets apply, no fill against another column). */
export function topXLeftOut(plan: TopXPlan | undefined, styles: Readonly<Record<number, SeriesStyle | undefined>>, placed: boolean): number[] {
  if (plan?.alone) return [];
  return Object.keys(styles).map(Number).filter((ch) => styles[ch]?.topX && (!plan?.aff || !placed || !!styles[ch]?.vectors));
}
