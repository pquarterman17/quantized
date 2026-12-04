// Where an annotation or a shape IS on a turned plot, for the drag editors (lib/uplotAnnotations.ts, lib/uplotShapes.ts).
// Their draw hooks are handed the upright view (lib/uplotTurnView.ts) and the canvas turns under it; their pointer
// handlers read the raw canvas, so a hit test must compare the pointer with where the draw lands: the layout is made
// through the SAME view, then each point goes through the view's canvas transform (`at`). On an upright plot `at` is
// the identity and the view is the plot, so nothing changes there. A PAGE-anchored object is not drawn from a data
// position on a turned plot (its fractions are canvas fractions, not view ones): its layout is placed through
// `canvasToView`, so it stays put on the page and is grabbed where it is drawn.
import type uPlot from "uplot";

import { annotationBox, type AnnotationLayout } from "./annotationGeometry";
import type { AnnotationHitGeometry } from "./annotationHit";
import { turnPoint } from "./noteRotate";
import type { ShapeGeom } from "./shapeHit";
import { isTurned, turnedFrame, uprightView } from "./uplotTurnView";

export interface OverlayFrame {
  turned: boolean;
  /** What the overlay is laid out against: the plot, or its upright view when turned. */
  lu: uPlot;
  /** A point of that layout in canvas pixels. */
  at: (x: number, y: number) => { x: number; y: number };
}

export function overlayFrame(u: uPlot): OverlayFrame {
  if (!isTurned(u)) return { turned: false, lu: u, at: (x, y) => ({ x, y }) };
  const [, , , , e, f] = turnedFrame(u).matrix; // view (x, y) -> canvas (e - y, f - x)
  return { turned: true, lu: uprightView(u), at: (x, y) => ({ x: e - y, y: f - x }) };
}

/** An annotation's hit geometry in canvas px (dot, label box) and its resize handle. A turned plot draws the label
 *  upright at the dot (lib/uplotTurnView.ts), on the side its view alignment names, so its box is built there. */
export function annotationHit(l: AnnotationLayout, fr: OverlayFrame): AnnotationHitGeometry & { handle: { x: number; y: number } } {
  const view = annotationBox(l);
  const vh = view.width > 0 ? { x: view.left + view.width, y: view.top + view.height } : { x: l.px + 10, y: l.py + 10 };
  const dot = fr.at(l.px, l.py);
  const noDot = l.rows ? { noDot: true as const } : {};
  if (!fr.turned) {
    // A rotated note: its box stays the unrotated one (the hit test turns the pointer back), its handle is where the turn puts it.
    const turn = l.rot && l.pivot ? { rot: l.rot, pivot: l.pivot } : {};
    const handle = l.rot && l.pivot ? turnPoint(vh, l.pivot, l.rot) : vh;
    return { id: "", px: dot.x, py: dot.y, box: view, handle, ...turn, ...noDot };
  }
  if (l.rows) {
    // A corner note is drawn in the view's frame: its box is the view box through the turn.
    const [p, q] = [fr.at(view.left, view.top), fr.at(view.left + view.width, view.top + view.height)];
    const box = { left: Math.min(p.x, q.x), top: Math.min(p.y, q.y), width: Math.abs(q.x - p.x), height: Math.abs(q.y - p.y) };
    return { id: "", px: dot.x, py: dot.y, box, handle: fr.at(vh.x, vh.y), ...noDot };
  }
  // Text: left-aligned on the canvas, above the anchor (view "left") or below it ("right"); rich text always above.
  const anchor = fr.at(l.rich && l.align === "right" ? l.tx - l.textWidth : l.tx, l.ty);
  const above = l.align === "left" || !!l.rich;
  const box = { left: anchor.x, top: above ? anchor.y - l.lineHeight : anchor.y, width: l.textWidth, height: l.lineHeight };
  return { id: "", px: dot.x, py: dot.y, box, handle: fr.at(vh.x, vh.y) };
}

type Pts = { x1: number; y1: number; x2: number; y2: number; x3?: number; y3?: number };
type Shapish = { id: string; kind: ShapeGeom["kind"] };

/** A shape's two (or three) points through `at`: its canvas geometry for the body hit test. */
function shapeCanvasPoints(l: Pts, fr: OverlayFrame): Pts {
  const [p, q] = [fr.at(l.x1, l.y1), fr.at(l.x2, l.y2)];
  const r = l.x3 !== undefined && l.y3 !== undefined ? fr.at(l.x3, l.y3) : null;
  return { x1: p.x, y1: p.y, x2: q.x, y2: q.y, ...(r ? { x3: r.x, y3: r.y } : {}) };
}

/** Every shape's hit geometry: `geom` in canvas px, `view` in the layout's own frame (its handles keep the order
 *  `shapeReshapeFields` names). Skips a shape with no layout. */
export function shapeGeoms<S extends Shapish>(
  u: uPlot,
  shapes: readonly S[],
  layout: (lu: uPlot, s: S) => Pts | null,
): { id: string; geom: ShapeGeom; view: ShapeGeom }[] {
  const fr = overlayFrame(u);
  const out: { id: string; geom: ShapeGeom; view: ShapeGeom }[] = [];
  for (const s of shapes) {
    const l = layout(fr.lu, s);
    if (l) out.push({ id: s.id, view: { id: s.id, kind: s.kind, ...l }, geom: { id: s.id, kind: s.kind, ...shapeCanvasPoints(l, fr) } });
  }
  return out;
}
export type ShapeGeoms = ReturnType<typeof shapeGeoms>;

/** `handles` (laid out in the view's frame, so each keeps its index for `shapeReshapeFields`) in canvas px. */
export const handlesInCanvas = (handles: { x: number; y: number }[], fr: OverlayFrame) => handles.map((h) => fr.at(h.x, h.y));

/** The handle whose fields a drag patches. A page-anchored rect or ellipse on a turned plot has its corners laid out
 *  through the view, where a corner's view x comes from the stored Y (the view is the canvas turned), so the
 *  corners that mix one endpoint's x with the other's y (handles 1 and 3) trade places; the rest keep theirs. */
export function reshapeHandle(fr: OverlayFrame, s: { kind: ShapeGeom["kind"]; anchor?: string }, handle: number): number {
  const corner = s.kind === "rect" || s.kind === "ellipse";
  return fr.turned && s.anchor === "page" && corner && handle % 2 === 1 ? 4 - handle : handle;
}
