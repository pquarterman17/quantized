// The Lasso Mask tool (gap audit 4 G19): drag a free-form outline around
// points; on release the enclosed points are masked (Shift: unmasked) as ONE
// undo step by the caller (`Stage/usePlotStageActions.ts` ->
// `lib/plotPointMask.lassoRows`). Only the outline lives here: it is drawn in
// css px over the plotting area and handed back in the same px, so the hit
// test runs in screen space on each point's own axis (a Y2 curve, a loop
// whose X runs back on itself). Part of the lazy tool-plugin chunk
// (`lib/uplotToolPlugins.ts`).

import type uPlot from "uplot";

import { setActiveGestureCancel } from "./gestureCancel";
import { pickMarksPlugin } from "./uplotPickMarks";
import type { RawPixelPlugin } from "./uplotPointer";
import { ownerDoc } from "./ownDocument";
import { plotRatio } from "./plotRatio";

/** Outline points closer than this (css px) are not recorded. */
const STEP_PX = 3;

export type LassoHandler = (u: uPlot, poly: [number, number][], unmask: boolean) => void;
export type PickHandler = (u: uPlot, at: [number, number]) => void;

export function lassoPlugin(onLasso: LassoHandler, color: string): RawPixelPlugin {
  let poly: [number, number][] = [];
  return {
    rawPixels: true, // the outline is plot-area px: a turned plot does not turn it
    hooks: {
      ready: (u: uPlot) => {
        const over = u.over;
        over.style.cursor = "crosshair";
        over.addEventListener("mousedown", (e: MouseEvent) => {
          if (e.button !== 0) return;
          e.preventDefault();
          const rect = over.getBoundingClientRect();
          // Clamped to the plotting area: a point off the view (zoomed out of
          // it) is never inside the outline, so it is never masked unseen.
          const clamp = (v: number, hi: number) => Math.min(hi, Math.max(0, v));
          const at = (ev: MouseEvent): [number, number] => [clamp(ev.clientX - rect.left, rect.width), clamp(ev.clientY - rect.top, rect.height)];
          poly = [at(e)];
          const onMove = (ev: MouseEvent) => {
            const p = at(ev);
            const last = poly[poly.length - 1];
            if (Math.hypot(p[0] - last[0], p[1] - last[1]) < STEP_PX) return;
            poly.push(p);
            u.redraw(false);
          };
          const stop = () => {
            ownerDoc(u.over).removeEventListener("mousemove", onMove);
            ownerDoc(u.over).removeEventListener("mouseup", onUp);
            setActiveGestureCancel(null);
          };
          const onUp = (ev: MouseEvent) => {
            stop();
            const done = poly;
            poly = [];
            u.redraw(false);
            if (done.length >= 3) onLasso(u, done, ev.shiftKey);
          };
          ownerDoc(u.over).addEventListener("mousemove", onMove);
          ownerDoc(u.over).addEventListener("mouseup", onUp);
          // Escape / right-click: drop the outline, mask nothing.
          setActiveGestureCancel(() => {
            stop();
            poly = [];
            u.redraw(false);
          });
        });
      },
      draw: (u: uPlot) => {
        if (poly.length < 2) return;
        const { ctx } = u;
        const pr = plotRatio(u);
        const { left, top } = u.bbox;
        ctx.save();
        ctx.strokeStyle = color;
        ctx.lineWidth = 1.5 * pr;
        ctx.setLineDash([4 * pr, 3 * pr]);
        ctx.beginPath();
        poly.forEach(([x, y], i) => (i ? ctx.lineTo(left + x * pr, top + y * pr) : ctx.moveTo(left + x * pr, top + y * pr)));
        ctx.closePath();
        ctx.stroke();
        ctx.restore();
      },
    },
  };
}

/** The Pick Points tool (gap plan item 22): a click (a press and release in
 *  place, so a drag is not one) is handed over on its OWN channel, as one
 *  point in css px over the plotting area. It shares nothing with the lasso's
 *  outline hand-off, so a pick can never reach the mask code. */
export function pickPlugin(onPick: PickHandler): RawPixelPlugin {
  const marks = pickMarksPlugin(); // the picked points are marked while picking too
  return {
    rawPixels: true,
    hooks: {
      ...marks.hooks,
      ready: (u: uPlot) => {
        (marks.hooks.ready as (u: uPlot) => void)(u);
        const over = u.over;
        over.style.cursor = "crosshair";
        over.addEventListener("click", (e: MouseEvent) => {
          if (e.button !== 0) return;
          const rect = over.getBoundingClientRect();
          onPick(u, [e.clientX - rect.left, e.clientY - rect.top]);
        });
      },
    },
  };
}
