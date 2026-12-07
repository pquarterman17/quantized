// The heads of another shape than the arrow (plan item 56, P69): a cross bar, a square, a circle, a diamond, centred on the END
// point of a line (an arrow's tip is its end point; these stand ON it, as Origin's dimension lines have their bars). Pure: the
// outline is a function of the end point, a point the line comes from, and the size in the unit of those points, so the screen
// (canvas px) and the export (`calc/figure_shape_heads.py`, display px) draw one shape. `tests/fixtures/wire/shape_heads.json`
// pins both to the same vertices.
//
// `len` runs along the line, `wid` across it; a bar is `wid` long and has no length; a circle is an ellipse of those two
// diameters turned to the line.
import type { Shape } from "./types";

/** The popup's head shapes, and `ar` / `ao`: the arrow head (filled, open) as an outline, for the ends of a path. */
export type HeadShape = NonNullable<NonNullable<Shape["look"]>["hk"]> | "ar" | "ao";
export type Pt = readonly [number, number];
export type HeadOutline =
  | { type: "segment"; points: [Pt, Pt] }
  | { type: "polygon"; points: Pt[] }
  | { type: "polyline"; points: Pt[] }
  | { type: "ellipse"; cx: number; cy: number; rx: number; ry: number; angle: number };

/** The outline of head `shape` at `tip` of the line coming from `from`; null when the two points coincide. */
export function headOutline(shape: HeadShape, tip: Pt, from: Pt, len: number, wid: number): HeadOutline | null {
  const d = Math.hypot(tip[0] - from[0], tip[1] - from[1]);
  if (d === 0) return null;
  const [ux, uy] = [(tip[0] - from[0]) / d, (tip[1] - from[1]) / d];
  const [nx, ny] = [-uy, ux];
  const at = (a: number, b: number): Pt => [tip[0] + ux * a + nx * b, tip[1] + uy * a + ny * b];
  const [hl, hw] = [len / 2, wid / 2];
  if (shape === "ar" || shape === "ao") {
    const pts = [at(0, 0), at(-len, hw), at(-len, -hw)] as [Pt, Pt, Pt];
    return shape === "ar" ? { type: "polygon", points: pts } : { type: "polyline", points: [pts[1], pts[0], pts[2]] };
  }
  if (shape === "bar") return { type: "segment", points: [at(0, hw), at(0, -hw)] };
  if (shape === "sq") return { type: "polygon", points: [at(hl, hw), at(hl, -hw), at(-hl, -hw), at(-hl, hw)] };
  if (shape === "di") return { type: "polygon", points: [at(hl, 0), at(0, hw), at(-hl, 0), at(0, -hw)] };
  return { type: "ellipse", cx: tip[0], cy: tip[1], rx: hl, ry: hw, angle: Math.atan2(uy, ux) };
}

/** Stroke or fill `outline` on a canvas: a bar is always a stroke; the others are filled, or an outline when `open`. */
export function paintHeadOutline(ctx: CanvasRenderingContext2D, o: HeadOutline, color: string, width: number, open: boolean): void {
  ctx.setLineDash([]);
  ctx.beginPath();
  if (o.type === "segment" || o.type === "polyline") {
    o.points.forEach((p, i) => (i ? ctx.lineTo(p[0], p[1]) : ctx.moveTo(p[0], p[1])));
  } else if (o.type === "polygon") {
    o.points.forEach((p, i) => (i ? ctx.lineTo(p[0], p[1]) : ctx.moveTo(p[0], p[1])));
    ctx.closePath();
  } else ctx.ellipse(o.cx, o.cy, o.rx, o.ry, o.angle, 0, Math.PI * 2);
  if (o.type === "segment" || o.type === "polyline" || open) {
    ctx.strokeStyle = color;
    ctx.lineWidth = width;
    ctx.stroke();
  } else {
    ctx.fillStyle = color;
    ctx.fill();
  }
}
