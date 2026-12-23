// Drawing one line, arrow, rectangle or ellipse on a canvas from its points, split out of lib/uplotShapes.ts: it takes a context and
// canvas-pixel points, never a uPlot instance, so any plot that can map a shape's points to its canvas (the statistics stage) draws
// shapes with the same function. The look it applies is `Shape`'s own (stroke, fill, opacity, width, dash and `look`, see
// lib/shapeStyle.ts); the export's twin is `calc/figure_shapes.py`.
import { drawArrowhead } from "./arrowhead";
import { boundingEllipse } from "./shapeHit";
import { headOutline, paintHeadOutline } from "./shapeHeads";
import { DEFAULT_SHAPE_WIDTH, resolveShapeFill, resolveShapeOpacity, resolveShapeStroke } from "./shapeLook";
import { hasHeadLook, resolveHeads, shapeDashPx } from "./shapeStyle";
import type { Shape } from "./types";

export interface ShapePoints { x1: number; y1: number; x2: number; y2: number }

type Heads = NonNullable<ReturnType<typeof resolveHeads>>;

export interface ResolvedShapeStyle {
  stroke: string;
  fill: string;
  opacity: number;
  width: number;
  dash: number[];
  /** Absent: the head every arrow had (to the same pixels as before the popup). Null: no head. */
  heads?: Heads | null;
  /** Canvas px per CSS px this style is already scaled by (`scaledShapeStyle`); absent: 1. Only the arrow's default head reads it. */
  unit?: number;
}

/** `style` with every length (width, dashes, head size) multiplied by `k`, canvas px per CSS px: a shape is the same size at 100, 125, 150 and 200 %. */
export function scaledShapeStyle(style: ResolvedShapeStyle, k: number): ResolvedShapeStyle {
  if (k === 1) return style;
  const h = style.heads;
  return { ...style, width: style.width * k, dash: style.dash.map((d) => d * k), unit: k, ...(h ? { heads: { ...h, len: h.len * k, wid: h.wid * k } } : {}) };
}

/** The style a shape is drawn in: its own fields over the plot's ink colour. */
export function shapeDrawStyle(s: Shape, ink: string): ResolvedShapeStyle {
  const width = s.width ?? DEFAULT_SHAPE_WIDTH;
  return {
    stroke: resolveShapeStroke(s, ink),
    fill: s.kind === "rect" || s.kind === "ellipse" || s.kind === "polygon" ? resolveShapeFill(s, ink) : "transparent",
    opacity: resolveShapeOpacity(s),
    width,
    dash: shapeDashPx(s),
    ...(hasHeadLook(s) ? { heads: resolveHeads(s, width) } : {}),
  };
}

/** One head at (tx, ty), pointing away from (fx, fy): a filled triangle, or two strokes when open. */
export function drawHead(ctx: CanvasRenderingContext2D, tx: number, ty: number, fx: number, fy: number, h: Heads, color: string, width: number): void {
  const len = Math.hypot(tx - fx, ty - fy);
  if (len === 0) return;
  if (h.shape) {
    const o = headOutline(h.shape, [tx, ty], [fx, fy], h.len, h.wid);
    if (o) paintHeadOutline(ctx, o, color, width, h.open);
    return;
  }
  const [ux, uy] = [(tx - fx) / len, (ty - fy) / len];
  const [bx, by] = [tx - ux * h.len, ty - uy * h.len];
  const [wx, wy] = [(-uy * h.wid) / 2, (ux * h.wid) / 2];
  ctx.setLineDash([]);
  ctx.beginPath();
  if (h.open) {
    ctx.strokeStyle = color;
    ctx.lineWidth = width;
    ctx.moveTo(bx + wx, by + wy);
    ctx.lineTo(tx, ty);
    ctx.lineTo(bx - wx, by - wy);
    ctx.stroke();
    return;
  }
  ctx.fillStyle = color;
  ctx.moveTo(tx, ty);
  ctx.lineTo(bx + wx, by + wy);
  ctx.lineTo(bx - wx, by - wy);
  ctx.closePath();
  ctx.fill();
}

export function drawOneShape(ctx: CanvasRenderingContext2D, kind: Shape["kind"], l: ShapePoints, style: ResolvedShapeStyle): void {
  ctx.save();
  ctx.globalAlpha = style.opacity;
  ctx.strokeStyle = style.stroke;
  ctx.fillStyle = style.fill;
  ctx.lineWidth = style.width;
  ctx.setLineDash(style.dash);
  if (kind === "line" || kind === "arrow") {
    ctx.beginPath();
    ctx.moveTo(l.x1, l.y1);
    ctx.lineTo(l.x2, l.y2);
    ctx.stroke();
    if (style.heads === undefined) {
      if (kind === "arrow") {
        ctx.setLineDash([]);
        const u = style.unit ?? 1;
        drawArrowhead(ctx, l.x1, l.y1, l.x2, l.y2, (8 + (style.width / u) * 2) * u, style.stroke);
      }
    } else if (style.heads) {
      if (style.heads.end) drawHead(ctx, l.x2, l.y2, l.x1, l.y1, style.heads, style.stroke, style.width);
      if (style.heads.start) drawHead(ctx, l.x1, l.y1, l.x2, l.y2, style.heads, style.stroke, style.width);
    }
  } else if (kind === "rect") {
    const x = Math.min(l.x1, l.x2);
    const y = Math.min(l.y1, l.y2);
    const w = Math.abs(l.x2 - l.x1);
    const h = Math.abs(l.y2 - l.y1);
    ctx.fillRect(x, y, w, h);
    ctx.strokeRect(x, y, w, h);
  } else {
    const { cx, cy, rx, ry } = boundingEllipse(l.x1, l.y1, l.x2, l.y2);
    ctx.beginPath();
    ctx.ellipse(cx, cy, Math.max(0, rx), Math.max(0, ry), 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
  }
  ctx.restore();
}
