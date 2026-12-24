// Moving the legend box by hand: a drag that starts anywhere on it that is not a draggable row (rows move it through
// their own drag, store/legendDragTargets), and Shift+arrows on a focused row. The place is written inside the plot
// frame (or to a corner position when dropped near one), or in the margin when pushed out past the frame; a drag is
// ONE undo step, Escape puts the box back. Lazy.

import { setActiveGestureCancel } from "../lib/gestureCancel";
import { handPlace } from "../lib/legendHand";
import { pastFrame, placeLegend, SNAP_PX, type Box } from "../lib/legendPlace";
import { ownerDoc } from "../lib/ownDocument";
import { useApp, type AppState } from "./useApp";

const DRAG_PX = 3;
/** Where the classic layout's floating plot toolbar makes a north corner start, px from the stage top (styles/shell.css). */
const BELOW_TOOLS_PX = 72;
const clamp01 = (v: number) => Math.min(1, Math.max(0, v));
type Place = Pick<AppState, "legendPos" | "legendXY" | "legendFrameXY">;
const current = (): Place => {
  const { legendPos, legendXY, legendFrameXY } = useApp.getState();
  return { legendPos, legendXY, legendFrameXY };
};

/** The store fields that put `box`'s top-left at client point `(left, top)`, and where it then stands (client px). A
 *  box reaching more than `slack` px out of the plot frame goes to the margin, as fractions of the stage; so does one on
 *  a stage with no frame (a polar plot). */
export function legendPlaceAt(box: HTMLElement, left: number, top: number, slack = SNAP_PX): { patch: Place; rect: Box } | null {
  const stage = box.parentElement;
  const over = stage?.querySelector(".u-over")?.getBoundingClientRect();
  const outer = stage?.getBoundingClientRect();
  if (!stage || !outer?.width || !outer.height) return null;
  const size = box.getBoundingClientRect();
  const { legendPos } = current();
  if (!over?.width || pastFrame({ left, top, width: size.width, height: size.height }, over, slack)) {
    const at = { left: outer.left + clamp01((left - outer.left) / outer.width) * outer.width, top: outer.top + clamp01((top - outer.top) / outer.height) * outer.height };
    const xy = handPlace(at.left, at.top, size.width, size.height, stage);
    return { rect: { ...at, width: size.width, height: size.height }, patch: { legendPos, legendXY: xy, legendFrameXY: null } };
  }
  const at = placeLegend({ left, top, width: size.width, height: size.height }, over);
  const patch: Place = "corner" in at ? { legendPos: at.corner, legendXY: null, legendFrameXY: null } : { legendPos, legendXY: null, legendFrameXY: at.xy };
  // Preview a north corner where it will be drawn: below the floating toolbar, where there is one.
  const tools = "corner" in at && at.corner.startsWith("n") && stage.querySelector(":scope > .qzk-float-tools");
  return { patch, rect: { left: at.left, top: tools ? Math.max(at.top, outer.top + BELOW_TOOLS_PX) : at.top, width: size.width, height: size.height } };
}

/** Write `next` as one undo step (nothing when the box did not move). `before` is restored first, so the step's
 *  snapshot is the state before any live preview. */
export function commitLegendPlace(next: Place, before: Place = current()): void {
  useApp.setState(before);
  if (JSON.stringify(next) === JSON.stringify(before)) return;
  useApp.getState().recordHistory("move legend");
  useApp.setState(next);
}

let settling = 0;

/** The first placement of a drag can re-lay the plot out (the box leaves the outside column), which changes the frame and
 *  the box it was worked out from. Place again for a few frames, so the box ends where the pointer holds it, also after a
 *  one-move flick that is already let go. */
function settle(box: HTMLElement, left: number, top: number, passes = 8): void {
  cancelAnimationFrame(settling);
  settling = requestAnimationFrame(() => {
    const at = legendPlaceAt(box, left, top);
    if (at && JSON.stringify(at.patch) !== JSON.stringify(current())) useApp.setState(at.patch);
    if (passes) settle(box, left, top, passes - 1);
  });
}

/** The drag of the box itself, from a press at `(x, y)`. */
export function dragLegend(press: { x: number; y: number }, box: HTMLElement): void {
  const doc = ownerDoc(box); // the window the box is shown in
  const start = box.getBoundingClientRect();
  const [gx, gy] = [press.x - start.left, press.y - start.top]; // the box keeps this grip under the pointer
  const before = current();
  let next: Place | null = null;
  const move = (e: MouseEvent) => {
    // A click with a little hand jitter is not a drag (it must not spoil the double-click that opens the popup).
    if (!next && Math.hypot(e.clientX - press.x, e.clientY - press.y) < DRAG_PX) return;
    const at = legendPlaceAt(box, e.clientX - gx, e.clientY - gy);
    if (!at) return;
    next = at.patch;
    useApp.setState(next);
    settle(box, e.clientX - gx, e.clientY - gy);
  };
  const stop = () => {
    doc.removeEventListener("mousemove", move);
    doc.removeEventListener("mouseup", up);
    setActiveGestureCancel(null);
  };
  const up = () => {
    stop();
    if (next) commitLegendPlace(next, before);
  };
  doc.addEventListener("mousemove", move);
  doc.addEventListener("mouseup", up);
  setActiveGestureCancel(() => {
    cancelAnimationFrame(settling);
    stop();
    useApp.setState(before);
  });
}

/** Shift+arrow on the legend: move it by `(dx, dy)` px. A run of presses is one undo step. */
export function nudgeLegend(box: HTMLElement, dx: number, dy: number): void {
  const r = box.getBoundingClientRect();
  // Past the snap distance in one press, so a box standing in a corner can leave it.
  const at = legendPlaceAt(box, r.left + dx, r.top + dy, 0); // no snap distance to overshoot: a press past the frame leaves it
  if (!at || JSON.stringify(at.patch) === JSON.stringify(current())) return;
  useApp.getState().recordHistoryCoalesced("move legend", "legend:nudge");
  useApp.setState(at.patch);
}
