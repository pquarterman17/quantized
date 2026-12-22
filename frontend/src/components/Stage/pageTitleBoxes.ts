// The boxes of every axis title drawn on a spatial page, in the page text layer's own pixels: a page label that touches
// the title of ANY panel (not only its own frame's edge) stands over its own frame (`lib/panelLayout.clearPageLabel`'s
// `avoid`; the export measures the same boxes, `calc/figure_page_labels.clear_labels_of_titles`). uPlot draws an axis title
// as a `.u-label` element, rotated by CSS for a Y axis, so its bounding rectangle is the box the reader sees.

import type { FrameRect } from "../../lib/panelLayout";
import { isHtml } from "../../lib/ownDocument";

// A statistics panel draws its axis titles on its own canvas, not as uPlot labels: it notes each title's box (canvas px)
// here as it draws, and the page text layer reads them back with the canvas's place on the page.
const drawn = new WeakMap<HTMLCanvasElement, Map<string, FrameRect>>();

/** Note (or, with `box` null, forget) the title `key` of the axis `ctx` is drawing, as a box in the canvas's own CSS px. */
export function noteTitleBox(ctx: CanvasRenderingContext2D, key: string, box: FrameRect | null): void {
  const canvas = ctx.canvas as unknown;
  if (!isHtml(canvas, "canvas")) return; // a test double has none
  const held = drawn.get(canvas) ?? new Map<string, FrameRect>();
  if (box) held.set(key, box);
  else held.delete(key);
  drawn.set(canvas, held);
}

/** Note the rotated Y title `text` just drawn: its top edge at `x`, centred on `cy`, `size` px thick (the box the reader sees). */
export function noteYTitle(ctx: CanvasRenderingContext2D, x: number, cy: number, size: number, text: string): void {
  const w = typeof ctx.measureText === "function" ? (ctx.measureText(text)?.width ?? 0) : 0;
  noteTitleBox(ctx, "y", { left: x, top: cy - w / 2, width: size, height: w });
}

/** The non-empty axis titles under `host`, as rectangles relative to `origin` (the layer's own top-left, in client px). */
export function titleBoxes(host: ParentNode, origin: { left: number; top: number }): FrameRect[] {
  const out: FrameRect[] = [];
  for (const el of host.querySelectorAll(".u-label")) {
    if (!el.textContent?.trim() || el.closest(".u-legend")) continue; // uPlot's own legend rows carry the class too
    const r = el.getBoundingClientRect();
    if (r.width <= 0 || r.height <= 0) continue;
    out.push({ left: r.left - origin.left, top: r.top - origin.top, width: r.width, height: r.height });
  }
  for (const canvas of host.querySelectorAll("canvas")) {
    const held = drawn.get(canvas);
    if (!held?.size) continue;
    const r = canvas.getBoundingClientRect();
    for (const b of held.values()) out.push({ left: r.left - origin.left + b.left, top: r.top - origin.top + b.top, width: b.width, height: b.height });
  }
  return out;
}

/** Whether two lists of boxes are the same to the pixel (a measuring effect writes state only when something moved). */
export const sameBoxes = (a: readonly FrameRect[], b: readonly FrameRect[]): boolean =>
  a.length === b.length && a.every((x, i) => Math.round(x.left) === Math.round(b[i].left) && Math.round(x.top) === Math.round(b[i].top) && Math.round(x.width) === Math.round(b[i].width) && Math.round(x.height) === Math.round(b[i].height));
