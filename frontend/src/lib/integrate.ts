// Trapezoidal area under a trace over an x-range, for the on-plot Integrate tool
// (∫). Pure + unit-tested. Each consecutive segment is clipped to [xlo,xhi] with
// the y values linearly interpolated at the boundaries (so the ends aren't
// snapped to the nearest sample). Null/non-finite endpoints drop that segment;
// an undefined y (a row the line is drawn across) is looked past.
// The result is ∫ y dx relative to y = 0 (signed: y < 0 subtracts) — distinct
// from the filled-to-baseline drawing, which is only illustrative.

/** Signed trapezoidal integral of (x, y) over [xlo, xhi]. Order of xlo/xhi is
 *  irrelevant (normalised). Returns 0 when nothing overlaps the range. */
export function trapz(
  x: readonly (number | null)[],
  y: readonly (number | null | undefined)[],
  xlo: number,
  xhi: number,
): number {
  const lo = Math.min(xlo, xhi);
  const hi = Math.max(xlo, xhi);
  const n = Math.min(x.length, y.length);
  let area = 0;
  // An `undefined` y is a row the curve is drawn ACROSS, not a point of it (a SIMS element's filled rows, lib/measuredRows): the
  // segment joins the points on either side, as the line does. A `null` is a gap and still breaks the curve.
  let i = 0;
  while (i < n && y[i] === undefined) i++;
  for (let j = i + 1; j < n; j++) {
    if (y[j] === undefined) continue;
    const a = i;
    i = j;
    const xa = x[a];
    const xb = x[j];
    const ya = y[a];
    const yb = y[j];
    if (xa == null || xb == null || ya == null || yb == null) continue;
    if (!Number.isFinite(xa) || !Number.isFinite(xb) || !Number.isFinite(ya) || !Number.isFinite(yb)) {
      continue;
    }
    // The segment's x-span (handles ascending or descending point order).
    const segLo = Math.min(xa, xb);
    const segHi = Math.max(xa, xb);
    const clipLo = Math.max(segLo, lo);
    const clipHi = Math.min(segHi, hi);
    if (clipHi <= clipLo) continue; // no overlap with the range
    // Linear y at a clip boundary along this segment.
    const interp = (xx: number): number => (xa === xb ? ya : ya + ((yb - ya) * (xx - xa)) / (xb - xa));
    area += ((interp(clipLo) + interp(clipHi)) / 2) * (clipHi - clipLo);
  }
  return area;
}
