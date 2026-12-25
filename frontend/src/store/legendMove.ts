// Moving the legend box by hand: a drag that starts anywhere on it that is not a draggable row (rows move it through
// their own drag, store/legendDragTargets), and Shift+arrows on a focused row. Dropped near a corner position, it takes
// that corner; anywhere else, inside the plot frame or out of it, it is kept as a hand placement against the frame
// (lib/legendHand), whole on the stage and on no number, title or angle label (lib/legendSettle), as wide as it was picked up. The first placement
// can re-lay the plot out, so every way of moving the box ends in `settle`. A drag is ONE undo step, Escape puts the box
// back. Lazy: loaded through lib/legendMoveLoader.

import { setActiveGestureCancel } from "../lib/gestureCancel";
import { handPlace } from "../lib/legendHand";
import { pastFrame, placeLegend, SNAP_PX, type Box } from "../lib/legendPlace";
import { askHand, droppedAs, dropSpot } from "../lib/legendSettle";
import { ownerDoc } from "../lib/ownDocument";
import { useApp, type AppState } from "./useApp";

const DRAG_PX = 3;
/** Where the classic layout's floating plot toolbar makes a north corner start, px from the stage top (styles/shell.css). */
const BELOW_TOOLS_PX = 72;
type Place = Pick<AppState, "legendPos" | "legendXY" | "legendFrameXY">;
const current = (): Place => {
  const { legendPos, legendXY, legendFrameXY } = useApp.getState();
  return { legendPos, legendXY, legendFrameXY };
};

/** How a box is held: where in it, the width it had when it was picked up, and where its top left stood. */
export interface Held { grip: readonly [number, number]; wide: number; from?: readonly [number, number] }
/** A shorter drag is a slip: a box past the frame is not on its way to a corner. After a longer one, a box that would go back to where
 *  it was takes another layout that has another clear spot. */
const AWAY_PX = 24;

/** The store fields that put `box`'s top-left at client point `(left, top)`, and where it then stands (client px). A
 *  box reaching more than `slack` px out of the plot frame is not snapped to anything; it stands whole on the stage, on
 *  the nearest spot clear of the plot's texts. `legendPos`: the corner setting to leave as it is (a free place never changes it).
 *  `held`: a box laid out smaller on the way stays under the pointer, and wraps at the width it was picked up with where that keeps
 *  it there. */
export function legendPlaceAt(box: HTMLElement, left: number, top: number, slack = SNAP_PX, legendPos = current().legendPos, held?: Held): { patch: Place; rect: Box } | null {
  const stage = box.parentElement;
  const over = stage?.querySelector(".u-over")?.getBoundingClientRect(); // none on a polar plot
  const outer = stage?.getBoundingClientRect();
  if (!stage || !outer?.width || !outer.height) return null;
  const free = (at: { left: number; top: number }, width: number, height: number, wide?: number): { patch: Place; rect: Box } => {
    const place = handPlace(at.left, at.top, width, height, stage);
    return { rect: { ...at, width, height }, patch: { legendPos, legendXY: wide ? [...place, wide] : place, legendFrameXY: null } };
  };
  const { width, height } = box.getBoundingClientRect();
  const sized = box.style.width.endsWith("px"), isFree = !!box.style.getPropertyValue("--lg-k");
  const [gx, gy] = held?.grip ?? [0, 0], at = (w: number, h: number) => [left + gx - Math.min(gx, w), top + gy - Math.min(gy, h)] as const;
  const [x, y] = at(width, height);
  const dragged = held?.from ? Math.hypot(left - held.from[0], top - held.from[1]) : Infinity;
  const to = over?.width && !pastFrame({ left: x, top: y, width, height }, over, dragged > AWAY_PX ? slack : 0) ? placeLegend({ left: x, top: y, width, height }, over) : null;
  // (at an edge the inset comes on top of the way back into the frame: farther than the snap distance is no snap)
  if (!to || (!("corner" in to) && Math.max(Math.abs(to.left - x), Math.abs(to.top - y)) > SNAP_PX)) {
    // still in the outside column or a corner: its free size is known on the next look (`settle`); one of a size the user set keeps it
    if (!isFree || sized) return free(dropSpot(stage, x, y, width, height), width, height);
    const found = askHand(box, at, held?.wide, dragged > AWAY_PX ? held?.from : undefined);
    const next = free({ left: found.fit.x, top: found.fit.y }, found.width, found.height, found.wide);
    droppedAs(stage, String(next.patch.legendXY), found.fit);
    return next;
  }
  const wraps = isFree && !sized ? current().legendXY?.[4] : undefined;
  if ("corner" in to && !wraps) { // (a corner setting has no width: a wrapped box would change its shape, and its place with it)
    // Preview a north corner where it will be drawn: below the floating toolbar, where there is one.
    const tools = to.corner.startsWith("n") && stage.querySelector(":scope > .qzk-float-tools");
    return { patch: { legendPos: to.corner, legendXY: null, legendFrameXY: null }, rect: { left: to.left, top: tools ? Math.max(to.top, outer.top + BELOW_TOOLS_PX) : to.top, width, height } };
  }
  return free({ left: to.left, top: to.top }, width, height, wraps);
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

/** The first placement of a move can re-lay the plot out (the box leaves the outside column), which changes the frame and
 *  the box it was worked out from. What is kept is the pointer: `place` works the stored place out again from the layout
 *  of the moment, for a few frames. It stops when anything else has set the legend since (undo, reset, another move). A corner is placed
 *  by the stylesheet: it is not worked out again, for the box may have another width there and be judged another way. */
export function settle(place: () => Place | null | undefined, passes = 12): void {
  cancelAnimationFrame(settling);
  if (!current().legendXY) return;
  const mine = JSON.stringify(current());
  settling = requestAnimationFrame(() => {
    if (JSON.stringify(current()) !== mine) return;
    const next = place();
    if (next && JSON.stringify(next) !== mine) useApp.setState(next);
    if (passes) settle(place, passes - 1);
  });
}

/** The drag of the box itself, from a press at `(x, y)`. */
export function dragLegend(press: { x: number; y: number }, box: HTMLElement): void {
  const doc = ownerDoc(box); // the window the box is shown in
  const start = box.getBoundingClientRect();
  const held: Held = { grip: [press.x - start.left, press.y - start.top], wide: Math.ceil(start.width), from: [start.left, start.top] }; // the box keeps this grip under the pointer
  const before = current();
  let at: (() => Place | undefined) | null = null; // the box where the pointer last held it
  const move = (e: MouseEvent) => {
    // A click with a little hand jitter is not a drag (it must not spoil the double-click that opens the popup).
    if (!at && Math.hypot(e.clientX - press.x, e.clientY - press.y) < DRAG_PX) return;
    at = () => legendPlaceAt(box, e.clientX - held.grip[0], e.clientY - held.grip[1], SNAP_PX, before.legendPos, held)?.patch;
    const next = at();
    if (!next) return;
    useApp.setState(next);
    settle(at);
  };
  const stop = () => {
    doc.removeEventListener("mousemove", move);
    doc.removeEventListener("mouseup", up);
    setActiveGestureCancel(null);
  };
  const up = () => {
    stop();
    if (!at) return;
    commitLegendPlace((current().legendXY && at()) || current(), before); // what stands on screen
    settle(at);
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
  // No snap distance to overshoot: a press past the frame leaves it, and one press leaves a corner.
  const at = () => legendPlaceAt(box, r.left + dx, r.top + dy, 0, undefined, { grip: [0, 0], wide: Math.ceil(r.width) })?.patch;
  const next = at();
  if (!next || JSON.stringify(next) === JSON.stringify(current())) return;
  useApp.getState().recordHistoryCoalesced("move legend", "legend:nudge");
  useApp.setState(next);
  settle(at);
}

// The legend's keys ride this chunk: one load for both.
export { runLegendKey } from "./legendKeyRun";
