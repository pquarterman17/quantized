// The reciprocal axis transform, on its own so the marker padding (`bubblePad.ts`) can recognise the scale.

/** The reciprocal transform: `fwd` AND `bwd` for a uPlot `distr: 100` scale
 *  (self-inverse). Non-positive input degrades gracefully to `NaN` (uPlot /
 *  the browser canvas simply skip a NaN pixel position) rather than `Infinity`
 *  — the SAME domain restriction the log scale already has (see
 *  `fullXExtents`/`fullYExtents`'s `log && v <= 0` guard, reused verbatim for
 *  `reciprocal`): physically this covers the Arrhenius case (T in Kelvin is
 *  always positive) without needing to reason about a pole-in-range sign
 *  flip for data that legitimately straddles zero. */
export function reciprocalTransform(v: number): number {
  return v > 0 ? 1 / v : NaN;
}
