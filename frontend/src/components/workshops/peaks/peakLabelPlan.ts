// Where "Label peaks" puts each dot: at (or one text box from) its tip, with the text clear of the curve, of the
// other labels and of the frame (lib/peakLabelClear.ts). Split out of usePeakLabels. Pure but for `plotSize`.

import { placeLabelsClear, DEFAULT_GEOMETRY, type ClearGeometry } from "../../../lib/peakLabelClear";
import { placeLabels, type LabelPlacement } from "../../../lib/peakLabels";

interface Tipped { center: number; fwhm: number; height: number; bg: number }

/** The y a label names: a peak's fitted apex (where its labels have always stood); a dip's fitted apex or, where it sticks
 *  out beyond it, the data's own lowest point under the dip's width (a line shape that stops short of a deep or saturated
 *  band would leave the label on the curve and its dot far above the tip). */
export function tipY(p: Tipped, x: readonly number[], y: readonly number[]): number {
  const apex = p.height + p.bg;
  const half = Number.isFinite(p.fwhm) && p.fwhm > 0 ? p.fwhm / 2 : 0;
  if (!(p.height < 0)) return apex;
  let tip = apex;
  for (let i = 0; i < x.length; i++) {
    if (Math.abs(x[i]! - p.center) > half || !Number.isFinite(y[i]!)) continue;
    if (y[i]! < tip) tip = y[i]!;
  }
  return tip;
}

/** The plot's size on screen, in pixels, or a typical one. Text size is fixed in pixels, so on a smaller plot a text
 *  line is a larger share of it. */
export function plotSize(): { w: number; h: number } {
  const over = typeof document === "undefined" ? null : document.querySelector(".u-over");
  const r = over?.getBoundingClientRect();
  return r && r.width > 50 && r.height > 50 ? { w: r.width, h: r.height } : { w: 770, h: 660 };
}

export function labelGeometry(size: { w: number; h: number }): ClearGeometry {
  return {
    ...DEFAULT_GEOMETRY,
    boxH: Math.max(DEFAULT_GEOMETRY.boxH, 34 / size.h),
    charW: Math.max(DEFAULT_GEOMETRY.charW, 9.6 / size.w),
    gapU: Math.max(DEFAULT_GEOMETRY.gapU, 6 / size.w),
  };
}

export interface LabelPlan {
  placements: (LabelPlacement | null)[];
  leftOut: number;
}

/** Linear and log y: the clear search. Reciprocal y: the older tier placement (no curve test), nothing left out. */
export function planLabels(args: {
  points: { x: number; y: number; below: boolean }[];
  labels: string[];
  xRange: [number, number];
  yRange: [number, number];
  yScale: string;
  trace: { x: readonly number[]; y: readonly number[] };
  reversed: boolean;
  size: { w: number; h: number };
}): LabelPlan {
  if ((args.yScale !== "linear" && args.yScale !== "log")) {
    return { placements: placeLabels(args.points, args.labels, args.xRange, args.yRange, args.yScale as never), leftOut: 0 };
  }
  return placeLabelsClear(args.points, args.labels, args.xRange, args.yRange, args.trace, {
    reversed: args.reversed, logY: args.yScale === "log", geometry: labelGeometry(args.size),
  });
}
