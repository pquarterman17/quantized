// ONE rule for the marks the stage and the export draw differently before (plan item 53, "screen and export"): the Q-Q reference line,
// the violin's inner bar and median dot, and the marker sizes of the strip, Q-Q and paired plots. The export's own numbers stay (an
// untouched export is byte-identical); the screen takes them. Export sizes are in points at a reference plot of `reference_axes_pt` wide;
// the screen draws them scaled by its plot's width over that (`markScale`, clamped), so a window's picture and the figure keep the same
// proportions. Pinned by `tests/fixtures/wire/stat_marker_rule.json`, which `figure_stat_rule.py`'s tests load too.
// A size the user types (a look) is absolute: one screen px is one export pt, as for every width in the app.

export const REFERENCE_AXES_PT = 360;
export const SCALE_MIN = 0.5;
export const SCALE_MAX = 2.5;

/** The export's sizes in points (the diameter of a marker; the width of a line). */
export const MARK_PT = {
  qqPoint: Math.sqrt(12),
  pairedPoint: Math.sqrt(18),
  violinBar: 3,
  violinDot: 5,
  violinDotEdge: 0.8,
} as const;

/** How many screen px one export pt is, on a plot `plotWidthPx` wide. */
export const markScale = (plotWidthPx: number): number => Math.min(SCALE_MAX, Math.max(SCALE_MIN, plotWidthPx / REFERENCE_AXES_PT));

/** The strip's dot: the screen's px diameter over a 700 px plot, as a share of the plot (`stat_dot_size.json`), clamped to 1.5 to 8. */
export const STRIP_DOT = { referencePlotPx: 700, diameterPx: 4, min: 1.5, max: 8 } as const;
export const stripDotDiameter = (plotWidthPx: number): number =>
  Math.min(STRIP_DOT.max, Math.max(STRIP_DOT.min, (STRIP_DOT.diameterPx / STRIP_DOT.referencePlotPx) * plotWidthPx));

/** The Q-Q reference line is solid on both sides. */
export const QQ_LINE_DASH: number[] = [];

/** The half width of a violin's outline (`violinOutline`: value, halfWidth 0..1) at `v`, by linear interpolation; 0 outside it. The export
 *  twin is `figure_violin_look.width_at`, pinned by `tests/fixtures/wire/violin_inner.json`. */
export function widthAt(profile: readonly { value: number; halfWidth: number }[], v: number): number {
  for (let i = 1; i < profile.length; i++) {
    const [a, b] = [profile[i - 1], profile[i]];
    if ((v >= a.value && v <= b.value) || (v <= a.value && v >= b.value)) {
      const span = b.value - a.value;
      return span === 0 ? a.halfWidth : a.halfWidth + ((v - a.value) / span) * (b.halfWidth - a.halfWidth);
    }
  }
  return 0;
}

/** The lines inside a violin for `inner` as [value, half-width fraction, dashed] rows: the median (solid) and/or the quartiles (dashed). */
export function innerLines(
  inner: "median" | "quartiles" | "both", q: readonly [number, number, number], profile: readonly { value: number; halfWidth: number }[],
): { value: number; half: number; dashed: boolean }[] {
  const at = (value: number, dashed: boolean) => ({ value, half: widthAt(profile, value), dashed });
  return [
    ...(inner === "median" || inner === "both" ? [at(q[1], false)] : []),
    ...(inner === "quartiles" || inner === "both" ? [at(q[0], true), at(q[2], true)] : []),
  ];
}
