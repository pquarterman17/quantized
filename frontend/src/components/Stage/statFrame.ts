// The plot's frame of a Statistics canvas (moved out of `statRender.ts`): all four sides, the sides Origin draws on an imported page
// (`StatAxisView.frame` list, F-1260), or (the page's "axis box" off) the left and the bottom only.

import type { StatAxisView } from "../../lib/statAxisView";
import type { Rect } from "./statRender";

/** The plot's frame: all four sides, the sides Origin draws on an imported page, or (the page's "axis box" off) the left and the bottom only. */
export function strokeFrame(ctx: CanvasRenderingContext2D, rect: Rect, frame: StatAxisView["frame"] | undefined) {
  if (frame === null || frame === undefined) return void ctx.strokeRect(rect.x + 0.5, rect.y + 0.5, rect.w, rect.h);
  const sides: readonly string[] = frame === false ? ["left", "bottom"] : frame;
  const [x0, y0, x1, y1] = [rect.x + 0.5, rect.y + 0.5, rect.x + rect.w + 0.5, rect.y + rect.h + 0.5];
  ctx.beginPath();
  const corner = sides.includes("left") && sides.includes("bottom"); // joined at the corner, as the frame always was
  if (corner) {
    ctx.moveTo(x0, y0);
    ctx.lineTo(x0, y1);
    ctx.lineTo(x1, y1);
  }
  const segs: [string, number[]][] = [["left", [x0, y0, x0, y1]], ["bottom", [x0, y1, x1, y1]], ["top", [x0, y0, x1, y0]], ["right", [x1, y0, x1, y1]]];
  for (const [s, [a, b, c, d]] of segs) {
    if (!sides.includes(s) || (corner && (s === "left" || s === "bottom"))) continue;
    ctx.moveTo(a, b);
    ctx.lineTo(c, d);
  }
  ctx.stroke();
}
