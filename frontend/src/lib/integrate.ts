// Trapezoidal area under a trace over an x-range, for the on-plot Integrate tool
// (∫). Pure + unit-tested. Each consecutive segment is clipped to [xlo,xhi] with
// the y values linearly interpolated at the boundaries (so the ends aren't
// snapped to the nearest sample). Null/non-finite endpoints drop that segment;
// an undefined y (a row the line is drawn across) is looked past.
// The result is ∫ y dx relative to y = 0 (signed: y < 0 subtracts) — distinct
// from the filled-to-baseline drawing, which is only illustrative.

/** Column `s` (1-based) of a drawn payload in the data's own values: a waterfall lift (`yShift`) or a curve offset/factor
 *  (`aff`) taken back off, as the cursor read-out does. A greyed excluded-row column (`muted`, appended after the lifted
 *  ones) carries the lift of its own curve. Missing cells stay `null` / `undefined`. */
export function trueColumn(
  cols: readonly (readonly (number | null | undefined)[])[],
  s: number,
  a: readonly [number, number] | undefined,
  yShift?: readonly number[],
  muted?: boolean,
  src: number = s, // the column whose lift this one carries (a "(selected)" mark takes its curve's)
): readonly (number | null | undefined)[] {
  const shift = a ? 0 : (yShift?.[src] ?? (muted && yShift ? yShift[src - yShift.length + 1] : 0) ?? 0);
  if (!a && !shift) return cols[s];
  return Array.from(cols[s], (v) => (v == null ? v : a ? (v - a[1]) / a[0] : v - shift));
}

/** The map a measuring tool takes off a column: the curve's offset/factor `a`, then its decade offset. Not for the
 *  cursor read-out, which reads the curve the legend names (×10^n). */
export function toolMap(a: readonly [number, number] | undefined, decades?: number): readonly [number, number] | undefined {
  if (!decades) return a;
  const f = 10 ** decades;
  return a ? [a[0] * f, a[1]] : [f, 0];
}

/** `label` without the decade suffix, for a number that is already unscaled. */
export function unscaledLabel(label: string, decades?: number): string {
  return decades ? label.replace(` ×10^${decades}`, "") : label;
}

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
