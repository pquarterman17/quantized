// The leader line of a note whose text stands off its dot (`look.dx` / `dy`, lib/noteOffset.ts): one definition, drawn by the canvas
// (lib/uplotAnnotations.ts) and by the export (calc/figure_peak_labels.py `leader_path`, same rule, same cases in
// tests/fixtures/wire/peak_labels.json). Lazy with the annotation plugin.
import { annotationBox, type AnnotationLayout } from "./annotationGeometry";
import { noteOffsetEm } from "./noteOffset";
import { turnPoint } from "./noteRotate";
import type { Annotation } from "./types";
import { plotRatio } from "./plotRatio";

export interface Pt { x: number; y: number }
export interface Rect { x0: number; y0: number; x1: number; y1: number }

/** Closer than this, dot and text need no line. */
export const LEADER_NEAR = 5;

/** The leader from `dot` to the text box `r`: straight to the facing edge when the dot is within the box's span, else up or down
 *  to the box's middle and across (one elbow). Null when the box is right beside the dot. */
export function leaderPath(dot: Pt, r: Rect): Pt[] | null {
  const dxOut = dot.x < r.x0 ? r.x0 - dot.x : dot.x > r.x1 ? dot.x - r.x1 : 0;
  const dyOut = dot.y < r.y0 ? r.y0 - dot.y : dot.y > r.y1 ? dot.y - r.y1 : 0;
  if (Math.hypot(dxOut, dyOut) <= LEADER_NEAR) return null;
  if (dxOut === 0) return [dot, { x: dot.x, y: dot.y < r.y0 ? r.y0 : r.y1 }];
  const cy = (r.y0 + r.y1) / 2;
  return [dot, { x: dot.x, y: cy }, { x: dot.x < r.x0 ? r.x0 : r.x1, y: cy }];
}

/** The box a note's text fills, as drawn (turned about its pivot when it is). */
export function layoutRect(l: AnnotationLayout): Rect {
  const b = annotationBox(l);
  const c = [{ x: b.left, y: b.top }, { x: b.left + b.width, y: b.top }, { x: b.left, y: b.top + b.height }, { x: b.left + b.width, y: b.top + b.height }];
  const pts = l.rot && l.pivot ? c.map((p) => turnPoint(p, l.pivot!, l.rot!)) : c;
  return { x0: Math.min(...pts.map((p) => p.x)), x1: Math.max(...pts.map((p) => p.x)), y0: Math.min(...pts.map((p) => p.y)), y1: Math.max(...pts.map((p) => p.y)) };
}

/** The note's leader path in canvas px, or null (no offset, or text beside its dot). */
export function noteLeader(l: AnnotationLayout, a: Pick<Annotation, "look" | "corner" | "text">): Pt[] | null {
  if (a.corner || !a.text || !noteOffsetEm(a.look)) return null;
  return leaderPath({ x: l.px, y: l.py }, layoutRect(l));
}

/** Draw `path` as a thin line in `ink`. */
export function drawLeader(ctx: CanvasRenderingContext2D, path: readonly Pt[], ink: string): void {
  ctx.save();
  ctx.strokeStyle = ink;
  ctx.globalAlpha = 0.7;
  ctx.lineWidth = Math.max(1, plotRatio());
  ctx.beginPath();
  path.forEach((p, i) => (i ? ctx.lineTo(p.x, p.y) : ctx.moveTo(p.x, p.y)));
  ctx.stroke();
  ctx.restore();
}
