// A rotated Y title never crosses into another panel's frame. On a small page the panels' frames stand closer than a title
// plus its tick numbers need (soil deep `Graph20` in a 381 px window: "RMSE (cm...)" ran over the neighbour's violins). Each
// statistics canvas notes its plot frame as it draws; a title looks at the frames of the OTHER canvases that lie left of its own
// frame and overlap its vertical span, and starts to the right of the nearest one. When even that leaves no room between that
// frame and its own tick numbers it is not drawn, and the canvas's tooltip carries its full text.

import type { FrameRect } from "../../lib/panelLayout";
import { isHtml } from "../../lib/ownDocument";

const frames = new WeakMap<HTMLCanvasElement, FrameRect>();

/** Clear space kept between a neighbour's frame and a title, and between a title and the numbers, px. */
const AIR = 3;

/** Note the plot frame (canvas CSS px) `ctx` is drawing. */
export function noteFrame(ctx: CanvasRenderingContext2D, rect: FrameRect): void {
  const canvas = ctx.canvas as unknown;
  if (isHtml(canvas, "canvas")) frames.set(canvas, rect);
}

/** The left edge of a title `size` px thick: `defaultX` unless a neighbour's frame (its right edge `neighbourRight`, same px as
 *  `defaultX`) is in the way, then just right of it; null when that is past the room left of the tick numbers (`frameLeft` is
 *  this panel's frame, `tickW` its widest number). No neighbour: `defaultX`, as before. */
export function slotYTitleX(defaultX: number, size: number, frameLeft: number, tickW: number, neighbourRight: number | null): number | null {
  if (neighbourRight === null || neighbourRight + AIR <= defaultX) return defaultX;
  const left = neighbourRight + AIR;
  return left <= frameLeft - 7 - tickW - AIR - size ? left : null;
}

/** The right edge (canvas px) of the nearest other canvas' frame that lies left of this one and overlaps `[top, bottom]` (canvas px). */
export function neighbourRightOf(ctx: CanvasRenderingContext2D, frameLeft: number, top: number, bottom: number): number | null {
  const own = ctx.canvas as unknown;
  if (!isHtml(own, "canvas")) return null;
  const o = own.getBoundingClientRect();
  let best: number | null = null;
  for (const c of own.ownerDocument.querySelectorAll("canvas")) {
    const f = c === own ? undefined : frames.get(c);
    if (!f) continue;
    const r = c.getBoundingClientRect();
    if (r.width <= 0 || r.height <= 0) continue;
    const right = r.left + f.left + f.width - o.left;
    const t = r.top + f.top - o.top;
    if (right > frameLeft || t >= bottom || t + f.height <= top) continue;
    if (best === null || right > best) best = right;
  }
  return best;
}
