// How a drawn shape looks when its own fields say nothing: opacity, stroke, fill, width and dash. Split out of `lib/uplotShapes.ts`
// (its size pin), which draws with these and re-exports them; the export's twin is `calc/figure_shape_paint.py`, pinned by
// `tests/fixtures/wire/shape_fill.json`.

import type { Shape } from "./types";

/** Default whole-shape opacity (fill AND stroke, ONE knob — MAIN #27) when
 *  the shape carries no explicit override: 1 for line/arrow (a mark should
 *  read at full strength); 0.35 for rect/ellipse (so a freshly drawn box
 *  reads as visibly translucent OVER the data it's marking, never hiding
 *  it). */
export function defaultShapeOpacity(kind: Shape["kind"]): number {
  return kind === "rect" || kind === "ellipse" || kind === "polygon" ? 0.35 : 1;
}

export function resolveShapeOpacity(shape: Pick<Shape, "kind" | "opacity">): number {
  return shape.opacity ?? defaultShapeOpacity(shape.kind);
}

/** Default stroke = the plot's own annotation ink color (matches every
 *  other un-styled overlay — ref lines, annotation text). */
export function resolveShapeStroke(shape: Pick<Shape, "stroke">, inkColor: string): string {
  return shape.stroke ?? inkColor;
}

/** Default fill = the shape's OWN resolved stroke — never a separately
 *  stored color (fill is only ever meaningful for rect/ellipse; callers
 *  simply don't apply it to arrow/line). */
export function resolveShapeFill(shape: Pick<Shape, "fill" | "stroke">, inkColor: string): string {
  // "none" and "" are not canvas colours (an invalid fillStyle is IGNORED, so the shape kept its previous
  // fill): they mean no fill. A colour with its own alpha (#rrggbbaa, rgba()) the canvas scales natively.
  const f = shape.fill;
  return f === undefined ? resolveShapeStroke(shape, inkColor) : f === "none" || f === "" ? "transparent" : f;
}

export const DEFAULT_SHAPE_WIDTH = 1.5;

/** Canvas `setLineDash` array for a shape's `dash` flag — a fixed pattern,
 *  a bit heavier than `refLinePlugin`'s (a shape's stroke usually reads
 *  thicker than a hairline reference line). */
export function shapeDashArray(shape: Pick<Shape, "dash">): number[] {
  return shape.dash ? [9, 5] : [];
}
