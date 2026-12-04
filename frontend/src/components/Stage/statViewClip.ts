// A painter's view window (`StatDrawData.view`, the Stat inset's magnifier) draws a sub-domain of
// its axes, so the marks that fall outside it are clipped to the plot frame, never over the ticks.

import type { StatView } from "../../lib/statInset";
import type { Rect } from "./statRender";
import { axisSide } from "./statAxisPaint";

/** Clip to `rect` when `view` is set; true when it did (the caller restores the context after its
 *  marks). */
export function clipToView(ctx: CanvasRenderingContext2D, rect: Rect, view: StatView | null | undefined): boolean {
  if (!view && !axisSide("x")?.lim && !axisSide("y")?.lim) return false; // the inset's window, or a range the page typed
  ctx.save();
  ctx.beginPath();
  ctx.rect(rect.x, rect.y, rect.w, rect.h);
  ctx.clip();
  return true;
}
