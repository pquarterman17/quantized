// Painting one many-point shape (polyline, polygon, curve, freehand: plan item 56, P75) on a canvas. It takes a coordinate MAPPER
// (a shape's point -> canvas px), never a uPlot instance, so any plot that can say where a point is on its canvas draws these shapes
// with the same function. The path is `lib/shapePath.ts`'s, the look is the shape's own (`lib/shapeDraw.shapeDrawStyle`), and the
// export's twin is `calc/figure_shape_path.py`.
import { headOutline, paintHeadOutline } from "./shapeHeads";
import type { ResolvedShapeStyle } from "./shapeDraw";
import { pathEnds, pathSegments, shapePts, type Pt, type PolyKind, type Seg } from "./shapePath";
import type { Shape } from "./types";

/** A point of the shape (its own coordinates) as a canvas px point, or null when it has no place. */
export type PointMapper = (p: Pt) => Pt | null;

/** The shape's points on the canvas, or null when any has no place (a zero on a log axis). */
export function canvasPoints(s: Pick<Shape, "pts" | "x1" | "y1" | "x2" | "y2">, map: PointMapper): Pt[] | null {
  const out: Pt[] = [];
  for (const p of shapePts(s)) {
    const q = map(p);
    if (!q) return null;
    out.push(q);
  }
  return out;
}

export function tracePath(ctx: CanvasRenderingContext2D, segs: readonly Seg[]): void {
  ctx.beginPath();
  for (const s of segs) {
    if (s.t === "M") ctx.moveTo(s.p[0], s.p[1]);
    else if (s.t === "L") ctx.lineTo(s.p[0], s.p[1]);
    else if (s.t === "C") ctx.bezierCurveTo(s.c1[0], s.c1[1], s.c2[0], s.c2[1], s.p[0], s.p[1]);
    else ctx.closePath();
  }
}

/** Draw `s` (a many-point kind) with `style`; `px` are its canvas points. A polygon is filled; an open shape carries the heads its
 *  look asks for, each standing on the path's own end tangent. */
export function drawPolyShape(ctx: CanvasRenderingContext2D, kind: PolyKind, px: readonly Pt[], style: ResolvedShapeStyle): void {
  const segs = pathSegments(kind, px);
  ctx.save();
  ctx.globalAlpha = style.opacity;
  ctx.strokeStyle = style.stroke;
  ctx.fillStyle = style.fill;
  ctx.lineWidth = style.width;
  ctx.lineJoin = "round";
  ctx.lineCap = "round";
  ctx.setLineDash(style.dash);
  tracePath(ctx, segs);
  if (kind === "polygon") ctx.fill();
  ctx.stroke();
  const h = style.heads;
  const ends = kind === "polygon" ? null : pathEnds(segs);
  if (h && ends) {
    for (const [on, e] of [[h.end, ends.end], [h.start, ends.start]] as const) {
      const o = on ? headOutline(h.shape ?? (h.open ? "ao" : "ar"), e.tip, e.from, h.len, h.wid) : null;
      if (o) paintHeadOutline(ctx, o, style.stroke, style.width, h.open);
    }
  }
  ctx.restore();
}
