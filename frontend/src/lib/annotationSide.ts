// Which side of its point an annotation's label stands on. Split out of lib/annotationGeometry.ts for its module ceiling.

/** How much higher (px) a label over its own point stands, clear of the dot. */
export const OVER_LIFT = 5;

/** Whether a label placed at `at` stands over its own point instead of beside it. */
export function labelOver(px: number, at: { x: number; align: "left" | "right" }, textWidth: number, offset: number): boolean {
  return at.align === "left" && at.x < px + offset && at.x + textWidth > px - offset;
}

/** Which side of its point a label stands on. A label with a dot whose point is inside the plot frame
 *  (`[left, right]`) stays inside the frame where it can, so it never runs through the frame line: right, left, or over
 *  its point (and then higher, `OVER_LIFT`); else, and
 *  without a frame (a page note, a text box), the whole canvas decides. The export's rule is the same
 *  (`calc/figure_note_side.py`, cases in `tests/fixtures/wire/annotation_side.json`). */
export function annotationLabelX(px: number, textWidth: number, offset: number, canvasW: number, frame: readonly [number, number] | null): { x: number; align: "left" | "right" } {
  if (frame && px >= frame[0] && px <= frame[1]) {
    if (px + offset + textWidth <= frame[1]) return { x: px + offset, align: "left" };
    if (px - offset - textWidth >= frame[0]) return { x: px - offset, align: "right" };
    const spare = frame[1] - frame[0] - textWidth;
    const gap = Math.min(offset, spare / 2); // off the frame line, as far as there is room
    if (spare >= 0) return { x: Math.max(frame[0] + gap, Math.min(px + offset, frame[1] - gap - textWidth)), align: "left" };
  }
  return clampAnnotationLabelX(px, textWidth, offset, 0, canvasW);
}

/** Where to draw one annotation's label text and which side to anchor it
 *  from, given the dot's already-clipped pixel x (`px`), the label's
 *  measured pixel width, the intended offset from the dot, and the plot
 *  area's horizontal bounds `[left, left + width]`.
 *
 *  Left-anchors at `px + offset` (the label sitting to the right of its dot,
 *  the normal case) unless that would run the label past the panel's right
 *  edge, in which case it flips to a right-anchor at `px - offset` (mirrored
 *  to the LEFT of the dot) — and if even that overflows the opposite edge
 *  (a label wider than the whole panel, or a dot pinned hard against one
 *  side), clamps the left-anchor position inward so the label's start stays
 *  on-panel rather than bleeding off it entirely.
 *
 *  Pure math, no canvas access — unit-testable without a 2D-context stub.
 *  Every mark drawn near a panel's left edge (any single-book figure's
 *  bottom-left-corner label, or every sub-panel of a multi-panel spread —
 *  each its own separately-canvased uPlot instance, so text spilling past
 *  ITS OWN left edge is simply invisible, not merely close to another
 *  panel's content) needs this: see `annotationPlugin`'s docstring for the
 *  root cause this replaces (an inherited `textAlign` that put the label
 *  BEHIND the dot instead of after it). */
export function clampAnnotationLabelX(
  px: number,
  textWidth: number,
  offset: number,
  left: number,
  width: number,
): { x: number; align: "left" | "right" } {
  const right = left + width;
  if (px + offset + textWidth <= right) return { x: px + offset, align: "left" };
  if (px - offset - textWidth >= left) return { x: px - offset, align: "right" };
  return { x: Math.max(left, Math.min(px + offset, right - textWidth)), align: "left" };
}
