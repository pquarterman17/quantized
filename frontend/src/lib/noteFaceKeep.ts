// What a note's paper halo or face leaves alone (kept apart from `noteFace`, which the startup chunk holds): the ticks, and the halo of a rich note.
import type uPlot from "uplot";

import { meets, NOTE_HALO_PX, ticksOf } from "./noteFace";
import type { Box } from "./noteKeepInFrame";
import { plotRatio } from "./plotRatio";

/** The tick marks and tick numbers the plot drew that meet `box` (canvas px): what a halo or a face over `box` leaves visible. */
export const ticksIn = (u: uPlot, box: Box): Box[] => {
  const g = NOTE_HALO_PX * plotRatio(u); // the halo reaches this far past the glyphs
  const wide = { left: box.left - g, top: box.top - g, width: box.width + 2 * g, height: box.height + 2 * g };
  return ticksOf(u).filter((r) => meets(wide, r));
};

/** Run `fn` with the drawing kept off `keep` (canvas px): a paper halo or face is painted round a tick, never over it. */
export function withoutBoxes(ctx: CanvasRenderingContext2D, keep: readonly Box[] | undefined, fn: () => void): void {
  if (!keep?.length) return fn();
  ctx.save();
  ctx.beginPath();
  ctx.rect(-1e6, -1e6, 2e6, 2e6);
  for (const r of keep) ctx.rect(r.left, r.top, r.width, r.height);
  ctx.clip("evenodd");
  fn();
  ctx.restore();
}

const NO_OP_RULES = new Set(["stroke", "fill", "beginPath", "moveTo", "lineTo", "closePath"]);
/** A context that draws every text run it is given as a paper outline of `width` px (a halo) and draws nothing else: run a rich note's own
 *  drawing over it, then over the real context, and the note has its halo as a plain note has. */
export function haloContext(ctx: CanvasRenderingContext2D, paper: string, width: number): CanvasRenderingContext2D {
  return new Proxy(ctx, {
    get(t, k) {
      if (k === "fillText") {
        return (text: string, x: number, y: number) => {
          t.save();
          t.strokeStyle = paper;
          t.lineWidth = width;
          t.lineJoin = "round";
          t.strokeText(text, x, y);
          t.restore();
        };
      }
      if (typeof k === "string" && NO_OP_RULES.has(k)) return () => {};
      const v = Reflect.get(t, k) as unknown;
      return typeof v === "function" ? (v as (...a: unknown[]) => unknown).bind(t) : v;
    },
    set(t, k, v) {
      Reflect.set(t, k, v);
      return true;
    },
  });
}
