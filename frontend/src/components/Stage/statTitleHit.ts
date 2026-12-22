// The texts a statistics canvas drew that can be typed in place (plans/OBJECT_EDITOR_CONTRACT.md, "In-place text"): the two axis
// titles and each group-axis tick label. The painters note each one as they draw it, with the box it occupies in the canvas's CSS
// px, so a double-click is resolved against what is on the screen and never against a second copy of the layout. Every paint
// starts by forgetting the last one's (`forgetDrawnTexts`).

import type { FrameRect } from "../../lib/panelLayout";
import type { DrawnText } from "../../store/inPlaceStat";
import { isHtml } from "../../lib/ownDocument";

export type { DrawnText };

const held = new WeakMap<HTMLCanvasElement, DrawnText[]>();

/** A new paint of `canvas` begins: the texts of the last one are gone. */
export function forgetDrawnTexts(canvas: HTMLCanvasElement): void {
  held.delete(canvas);
}

/** Note a text just drawn on `ctx`'s canvas (a test double with no real canvas notes nothing). */
export function noteDrawnText(ctx: CanvasRenderingContext2D, t: DrawnText): void {
  const canvas = ctx.canvas as unknown;
  if (!isHtml(canvas, "canvas") || !t.text) return;
  const list = held.get(canvas) ?? [];
  list.push(t);
  held.set(canvas, list);
}

/** The text under (x, y), canvas CSS px: titles first, then the tick labels. */
export function drawnTextAt(canvas: HTMLCanvasElement, x: number, y: number): DrawnText | null {
  const list = held.get(canvas) ?? [];
  const inside = (b: FrameRect) => x >= b.left - 3 && x <= b.left + b.width + 3 && y >= b.top - 2 && y <= b.top + b.height + 2;
  return list.find((t) => t.kind !== "tick" && inside(t.box)) ?? list.find((t) => t.kind === "tick" && inside(t.box)) ?? null;
}

/** The width of `text` in the context's current font (0 where a test double cannot measure). */
export function textWidth(ctx: CanvasRenderingContext2D, text: string): number {
  return typeof ctx.measureText === "function" ? (ctx.measureText(text)?.width ?? 0) : 0;
}
