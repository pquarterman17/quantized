// Axis padding for bubble (size-by) series (the half of `bubblePad.ts` only the
// size-by chunk calls: `marksImpl`). Moved out of the entry chunk; the marker
// padding every plot needs stays in `bubblePad.ts`.

import type uPlot from "uplot";

import { isReciprocalScale, padForRadius, padForRadiusReciprocal } from "./bubblePad";
import type { ColorScatterSpec } from "./colorscatter";
import { plotRatio } from "./plotRatio";

/** The largest bubble radius (CSS px) among `specs`. */
export function maxBubbleRadius(specs: Iterable<ColorScatterSpec>): number {
  let d = 0;
  for (const s of specs) for (const v of s.diam ?? []) if (v != null && v > d) d = v;
  return d / 2;
}

/** uPlot's own Y autoscale for a plain range: a 10 % soft pad that never
 *  crosses zero (`rangeNum(min, max, 0.1, true)`), kept local so this lazy
 *  chunk imports nothing from the eager bundle. */
function softPad(min: number, max: number): [number, number] {
  const pad = (max - min || Math.abs(max) || 1) * 0.1;
  return [min < 0 ? min - pad : Math.max(0, min - pad), max >= 0 ? max + pad : Math.min(0, max + pad)];
}

/** Wrap `scales.x` / `scales.y` so their autoscale leaves room for the biggest
 *  bubble. A fixed limit (`xFixed`, or `fixedYScale`'s static pair) is left
 *  alone. Mutates `scales`. */
export function padBubbleScales(scales: uPlot.Scales, sized: Map<number, ColorScatterSpec>, xFixed = false): void {
  const radius = maxBubbleRadius(sized.values());
  if (!sized.size || radius <= 0) return;
  for (const key of ["x", "y"] as const) {
    const sc = scales[key];
    if (!sc || (sc.distr as number) === 3 || Array.isArray(sc.range) || (key === "x" && xFixed)) continue;
    const inner = sc.range as uPlot.Range.Function | undefined;
    const reciprocal = isReciprocalScale(sc);
    sc.range = (u, min, max, k) => {
      const base: uPlot.Range.MinMax =
        typeof inner === "function" ? inner(u, min, max, k) : key === "x" ? [min as number, max as number] : softPad(min as number, max as number);
      const [lo, hi] = base;
      if (lo == null || hi == null) return base;
      // The data extent of the visible sized series on this scale.
      let dmin = Infinity;
      let dmax = -Infinity;
      for (const col of sized.keys()) {
        const s = u.series[col];
        if (!s || s.show === false || (key === "y" && (s.scale ?? "y") !== "y")) continue;
        const ys = u.data[col];
        const vs = key === "x" ? u.data[0] : ys;
        vs?.forEach((v, r) => {
          if (v == null || !Number.isFinite(v) || ys?.[r] == null || (reciprocal && v <= 0)) return;
          if (v < dmin) dmin = v;
          if (v > dmax) dmax = v;
        });
      }
      if (dmin > dmax || lo > dmin || hi < dmax) return base; // none drawn, or a zoomed view
      const dpr = plotRatio(u);
      const bb = u.bbox as { width?: number; height?: number } | undefined;
      const px = key === "x" ? (bb?.width ? bb.width / dpr : u.width - 80) : bb?.height ? bb.height / dpr : u.height - 70;
      return (reciprocal ? padForRadiusReciprocal : padForRadius)(lo, hi, dmin, dmax, radius, px);
    };
  }
}
