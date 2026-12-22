// The DRAW-NEW-SHAPE gesture of lib/uplotShapes.ts, split out of it: a drag anywhere on the plot creates a shape of
// `kind`. The pointer is read along each scale's OWN direction (`pointerVal`), so a turned plot (horizontal bars,
// Plot > Exchange X-Y) stores the same data coordinates an upright one does for the same drag, and the kind's snap
// (a scale bar's axis, an angle's second arm) is made through the upright view the preview is drawn in.
import type uPlot from "uplot";

import { CLICK_PX } from "./pointGesture";
import type { Shape } from "./types";
import { drawnExtras, snapDraw } from "./uplotMeasureShapes";
import { isTurned, uprightView } from "./uplotTurnView";
import { pointerVal } from "./uplotPointerPx";
import { ownerDoc } from "./ownDocument";

export type DrawKind = Shape["kind"] | "textbox";
export type DrawLive = { kind: DrawKind; x1: number; y1: number; x2: number; y2: number; x3?: number; y3?: number };

export interface DrawGestureHooks {
  /** The live preview (null when the gesture ends). */
  setLive: (live: DrawLive | null) => void;
  /** The commit of a finished gesture (`ShapeEditOpts.onDrawCommit`). */
  commit?: (kind: DrawKind, x1: number, y1: number, x2: number, y2: number, extra?: Partial<Pick<Shape, "x3" | "y3" | "length" | "orient">>) => void;
  redrawSoon: (u: uPlot) => void;
}

/** Run one draw gesture that began with mousedown `e` on `u`. */
export function runShapeDraw(u: uPlot, e: MouseEvent, kind: DrawKind, h: DrawGestureHooks): void {
  const rect = u.root.getBoundingClientRect();
  const overRect = u.over.getBoundingClientRect();
  const down = { x: e.clientX - rect.left, y: e.clientY - rect.top };
  const snapFrame = isTurned(u) ? uprightView(u) : u;
  const startX = pointerVal(u, overRect, e, "x");
  const startY = pointerVal(u, overRect, e, "y");
  let live: DrawLive = { kind, x1: startX, y1: startY, x2: startX, y2: startY };
  h.setLive(live);
  u.redraw();
  const onMoveEv = (ev: MouseEvent) => {
    live = { kind, x1: startX, y1: startY, ...snapDraw(snapFrame, kind, startX, startY, pointerVal(u, overRect, ev, "x"), pointerVal(u, overRect, ev, "y")) };
    h.setLive(live);
    u.redraw();
  };
  const onUp = (ev: MouseEvent) => {
    ownerDoc(u.over).removeEventListener("mousemove", onMoveEv);
    ownerDoc(u.over).removeEventListener("mouseup", onUp);
    const up = { x: ev.clientX - rect.left, y: ev.clientY - rect.top };
    // "textbox" commits on ANY click (a point placement); a real shape kind needs actual drag travel — a plain click
    // leaves the mode active for a retry.
    const moved = Math.hypot(up.x - down.x, up.y - down.y) >= CLICK_PX;
    if (kind === "textbox" || moved) h.commit?.(kind, live.x1, live.y1, live.x2, live.y2, drawnExtras(kind, live));
    h.setLive(null);
    u.redraw();
    h.redrawSoon(u);
  };
  ownerDoc(u.over).addEventListener("mousemove", onMoveEv);
  ownerDoc(u.over).addEventListener("mouseup", onUp);
}
