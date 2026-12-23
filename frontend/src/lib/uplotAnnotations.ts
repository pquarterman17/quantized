// The text-annotation draw + pointer plugin, split out of lib/uplotOverlays.ts
// as a STARTUP CHUNK for the eager budget (bundle diet slice 31): loaded right
// after startup by lib/annotationsLoader.ts, read by `uplotOpts.buildOpts`
// through `loadedAnnotations()`. The geometry (`annotationLayout`,
// `annotationBox`, ...) and the edit-option types stay in uplotOverlays.ts,
// shared with the inspector and the pointer tool.
import { plotRatio } from "./plotRatio";
import { noteOffsetEm } from "./noteOffset";
import { drawLeader, noteLeader } from "./noteLeader";
import type uPlot from "uplot";
import {
  claimCursor,
  cursorClaimed,
  hitTestAnnotationBody,
  hitTestAnnotationHandle,
  overPointerToCanvas,
} from "./annotationHit";
import { CLICK_PX } from "./pointGesture";
import { readNoteLook } from "./objectLookRead";
import { drawNoteBody, withNoteTurn } from "./annotationNoteDraw";
import { noteHalo } from "./noteFace";
import { inkedNotes } from "./statNoteInk";
import { ticksIn } from "./noteFaceKeep";
import { inkOverFill } from "./inkOverFill";

import type { Annotation } from "./types";
import {
  annotationAnchorConversions,
  annotationBox,
  annotationLayout,
  type AnnotationLayout,
  clampPageXY,
  clampToCanvas,
  fontPx,
  type AnnotationEditOpts,
} from "./annotationGeometry";
import { onLoadFailure, runLazy } from "./runLazy";
import { annotationHit, overlayFrame } from "./turnedOverlayHit";
import { isTurned, viewToCanvas } from "./uplotTurnView";
import { clampAnnotationSize } from "./uplotOverlays";
import { pointerVal } from "./uplotPointerPx";
import { ownerDoc } from "./ownDocument";
const MOVE = "mousemove", UP = "mouseup";
// The last click on a note, kept outside the plugin: selecting a note rebuilds the plot, and the rebuilt plugin must still know
// the click before it (a double-click that opens the popup would otherwise need a priming click first).
let lastClick: { id: string | null; time: number } = { id: null, time: 0 };
/** The canvas-px boxes of the notes the last draw put on a plot: the auto legend keeps clear of them (lib/legendAutoPlace). */
export const noteBoxes = new WeakMap<object, { left: number; top: number; width: number; height: number }[]>();
/** Forget the last click (a test of one plugin must not see another test's press). */
export const resetNoteClick = (): void => { lastClick = { id: null, time: 0 }; lastEditAt = -Infinity; };
// When the last double-click opened an editor. Playwright's and a real double-click's SECOND press lands on the plot too (the
// editor is not mounted yet); its release must not count as a fresh click, or the next press within DBLCLICK_MS reads as a
// second double-click and the drag the user meant is lost.
let lastEditAt = -Infinity;
const DBLCLICK_MS = 400;
/** The click a release leaves behind for the next press to pair with: none after a drag, or in the tail of a double-click. The
 *  tail is judged by when the PRESS began as well as the release: a release delayed past the window (the editor mounting stalls
 *  the page) still ends a press that was part of the double-click. */
const clickAfter = (id: string, moved: boolean, at: number, pressedAt: number): { id: string | null; time: number } =>
  moved || at - lastEditAt < DBLCLICK_MS || pressedAt - lastEditAt < DBLCLICK_MS ? { id: null, time: 0 } : { id, time: at };

/** A dragged text's new offset, written to the note (the plot hands in no callback for it: this chunk is lazy, the wiring would not be). */
function commitOffset(id: string, dx: number, dy: number): void {
  // Loaded on the drag's release: the plot's marks stay free of the app store.
  void runLazy("Loading the note editor…", () => import("../store/useApp")).then(({ useApp }) => {
    const st = useApp.getState();
    st.updateAnnotation(id, { look: { ...st.annotations.find((x) => x.id === id)?.look, dx, dy } });
  }, onLoadFailure);
}

export function annotationPlugin(
  given: Annotation[],
  color: string,
  font: string,
  opts?: AnnotationEditOpts,
): uPlot.Plugin {
  const annotations = inkedNotes(given, !!opts?.dark, color) as Annotation[]; // imported black follows the ink on a dark plot (screen only)
  // Live overrides while a pointer-mode gesture owns the pointer (plugin-
  // local canvas redraw only; the store commits ONCE on release).
  let dragMove: { id: string; x: number; y: number } | null = null;
  let dragResize: { id: string; size: number } | null = null;
  let dragText: { id: string; dx: number; dy: number } | null = null; // the text of a note off its dot, in em
  let destroyed = false;
  // Double-click-to-edit tracking (see the mousedown handler's doc for why
  // this isn't a native "dblclick" listener).
  let lastEmptyClickTime = 0;

  const redrawSoon = (u: uPlot) =>
    requestAnimationFrame(() => {
      if (!destroyed) u.redraw();
    });

  /** The annotation actually drawn for `a` — its live drag/resize override
   *  when one is in flight, else itself unchanged. */
  const live = (a: Annotation): Annotation => {
    if (dragMove?.id === a.id) return { ...a, x: dragMove.x, y: dragMove.y };
    if (dragResize?.id === a.id) return { ...a, size: dragResize.size };
    if (dragText?.id === a.id) return { ...a, look: { ...a.look, dx: dragText.dx, dy: dragText.dy } };
    return a;
  };
  // What is drawn and hit-tested is sized in CSS px: the note's own size and the base font are scaled by the plot's pixel ratio
  // (the geometry below is canvas px), so a note is the same size at 100, 125, 150 and 200 %. `size` stays CSS px in the store and the export.
  const sized = (a: Annotation, k: number): Annotation => (a.size && k !== 1 ? { ...a, size: a.size * k } : a);
  const fontAt = (k: number): string => (k === 1 ? font : font.replace(/(\d+(?:\.\d+)?)px/, (_m, px: string) => `${parseFloat(px) * k}px`));

  return {
    hooks: {
      destroy: () => {
        destroyed = true;
      },
      ready:
        opts?.interactive
          ? (u: uPlot) => {
              const over = u.over;
              const o = opts;

              // Current on-canvas geometry for every annotation (live-override
              // aware) — recomputed per event, not cached: annotation counts
              // are small (a handful of labels), so this stays cheap.
              // On a turned plot the layout is made through the upright view and mapped to canvas px (lib/turnedOverlayHit.ts).
              type Geom = { id: string; layout: AnnotationLayout; hit: ReturnType<typeof annotationHit> };
              const geoms = (): Geom[] => {
                const fr = overlayFrame(u);
                return annotations
                  .map((a) => {
                    const k = plotRatio(u);
                    const layout = annotationLayout(fr.lu, sized(live(a), k), fontAt(k), annotations);
                    return layout ? { id: a.id, layout, hit: annotationHit(layout, fr) } : null;
                  })
                  .filter((v): v is Geom => v != null);
              };
              const hitGeoms = (gs: Geom[]) => gs.map((g) => ({ ...g.hit, id: g.id }));
              const handleFor = (id: string, gs: Geom[]) => gs.find((x) => x.id === id)?.hit.handle ?? null;

              // Interaction surface = u.root (the WHOLE plot, axes margins
              // included) — a label dragged into the margin must stay
              // reachable (owner report 2026-07-11: outside the axes box it
              // "just is gone"). Pointer events arrive in CSS px relative to
              // root; the layout geometry is CANVAS px. root spans the canvas
              // exactly, so the conversion is overPointerToCanvas with the
              // full-canvas frame — see its doc for the DPR bug it fixes.
              const root = u.root;
              const canvasPointer = (rect: DOMRect, cssX: number, cssY: number) =>
                overPointerToCanvas(
                  { left: 0, top: 0, width: u.ctx.canvas.width, height: u.ctx.canvas.height },
                  rect,
                  cssX,
                  cssY,
                );
              const setCursor = (c: string) => {
                root.style.cursor = c === "default" ? "" : c;
                over.style.cursor = c;
              };

              root.addEventListener(MOVE, (e: MouseEvent) => {
                if (dragMove || dragResize || dragText) return; // cursor fixed while a drag owns the pointer
                const rect = root.getBoundingClientRect();
                const p = canvasPointer(rect, e.clientX - rect.left, e.clientY - rect.top);
                const gs = geoms();
                const selId = o.selectedId ?? null;
                if (selId && hitTestAnnotationHandle(handleFor(selId, gs), p, 8 * p.scale)) {
                  setCursor("nwse-resize");
                  claimCursor(e);
                  return;
                }
                // Bug 2: only WRITE a cursor on our own positive hit, or on a
                // miss that no earlier same-event listener already claimed
                // (shapesPlugin registers on this same root FIRST — see
                // claimCursor's doc) — otherwise a shape's "move" cursor gets
                // clobbered back to "default" by this plugin's own miss.
                if (hitTestAnnotationBody(hitGeoms(gs), p, 8 * p.scale)) {
                  setCursor("move");
                  claimCursor(e);
                } else if (!cursorClaimed(e)) {
                  setCursor("default");
                }
              });

              root.addEventListener(
                "mousedown",
                (e: MouseEvent) => {
                  if (e.button !== 0) return;
                  const rect = root.getBoundingClientRect();
                  const down = { x: e.clientX - rect.left, y: e.clientY - rect.top };
                  const downCanvas = canvasPointer(rect, down.x, down.y);
                  const gs = geoms();
                  const selId = o.selectedId ?? null;
                  const handle = selId ? handleFor(selId, gs) : null;

                  // Resize handle (only live for the currently-selected annotation).
                  if (selId && hitTestAnnotationHandle(handle, downCanvas, 8 * downCanvas.scale)) {
                    e.preventDefault();
                    // stopImmediatePropagation (not just stopPropagation): shapesPlugin
                    // shares this SAME root node for its own capture-phase mousedown
                    // listener — plain stopPropagation() does NOT stop a sibling
                    // listener on the SAME node, only propagation to the NEXT node
                    // (bug-hunt Bug 1). This branch OWNS the gesture, so it must claim
                    // the event outright.
                    e.stopImmediatePropagation();
                    const a = annotations.find((x) => x.id === selId)!;
                    const startSize = a.size ?? fontPx(font);
                    dragResize = { id: selId, size: startSize };
                    const onMoveEv = (ev: MouseEvent) => {
                      // Drag down/right grows the label, up/left shrinks it —
                      // a plain vertical-distance-from-mousedown mapping (¼ px
                      // of size per px of drag) is simple and predictable; the
                      // final commit clamps to [MIN_ANNOTATION_SIZE, MAX_ANNOTATION_SIZE].
                      const dy = ev.clientY - rect.top - down.y;
                      dragResize = { id: selId, size: clampAnnotationSize(startSize + dy * 0.25) };
                      u.redraw();
                    };
                    const onUp = (ev: MouseEvent) => {
                      ownerDoc(u.over).removeEventListener(MOVE, onMoveEv);
                      ownerDoc(u.over).removeEventListener(UP, onUp);
                      const up = { x: ev.clientX - rect.left, y: ev.clientY - rect.top };
                      // A plain click on the handle (no drag) commits nothing —
                      // same no-op-avoidance as the move gesture below.
                      if (dragResize && Math.hypot(up.x - down.x, up.y - down.y) >= CLICK_PX) {
                        o.onResize?.(dragResize.id, dragResize.size);
                      }
                      dragResize = null;
                      u.redraw();
                      redrawSoon(u);
                    };
                    ownerDoc(u.over).addEventListener(MOVE, onMoveEv);
                    ownerDoc(u.over).addEventListener(UP, onUp);
                    return;
                  }

                  const hit = hitTestAnnotationBody(hitGeoms(gs), downCanvas, 8 * downCanvas.scale);
                  if (hit == null) {
                    // Empty canvas: don't block uPlot's own drag (box zoom stays
                    // the pointer tool's muscle-memory gesture). A plain click
                    // (no drag) deselects; a DOUBLE click resets the zoom
                    // (owner ask 2026-07-11: an accidental box-zoom needs a
                    // fast way back) — through the store's resetView so
                    // committed xLim/yLim (e.g. an applied Origin figure's
                    // fixed ranges) clear too, which uPlot's own internal
                    // dblclick-autoscale cannot do.
                    const onUp = (ev: MouseEvent) => {
                      ownerDoc(u.over).removeEventListener(UP, onUp);
                      const up = { x: ev.clientX - rect.left, y: ev.clientY - rect.top };
                      if (Math.hypot(up.x - down.x, up.y - down.y) >= CLICK_PX) return;
                      const now = Date.now();
                      if (now - lastEmptyClickTime < DBLCLICK_MS) {
                        lastEmptyClickTime = 0;
                        // Internal-scale reset first (covers a limit-less box
                        // zoom); the store callback then clears committed lims.
                        u.setData(u.data);
                        o.onResetView?.();
                      } else {
                        lastEmptyClickTime = now;
                        o.onSelect?.(null);
                      }
                    };
                    ownerDoc(u.over).addEventListener(UP, onUp);
                    return;
                  }

                  // On an annotation: own the gesture (capture-phase beats box zoom
                  // AND beats uPlot's own native dblclick-reset — see below).
                  // stopImmediatePropagation (bug-hunt Bug 1): see the resize-handle
                  // branch's doc above — a plain stopPropagation() left this SAME
                  // mousedown reaching a sibling shapesPlugin listener registered on
                  // the same root, which then ran its OWN empty-hit branch (a click on
                  // an annotation isn't a hit on any shape) and reset zoom/deselected.
                  e.preventDefault();
                  e.stopImmediatePropagation();
                  o.onSelect?.(hit);

                  // Double-click-to-edit, detected as two mousedowns on the SAME
                  // annotation within DBLCLICK_MS — NOT a native "dblclick"
                  // listener: uPlot binds its own dblclick-to-autoscale handler to
                  // this same `over` element during construction, which fires
                  // BEFORE a plugin's `ready` hook can attach anything (at-target
                  // listeners run in REGISTRATION order, not capture/bubble order),
                  // so a second `dblclick` listener here could race uPlot's own and
                  // still reset the zoom. Reusing the ALREADY-capture-phase
                  // mousedown handler (which already preempts uPlot for this
                  // gesture) sidesteps the race entirely.
                  const now = e.timeStamp; // the event's own time, not the clock at handling
                  const isDblClick = lastClick.id === hit && now - lastClick.time < DBLCLICK_MS;
                  if (isDblClick) { lastClick = { id: null, time: 0 }; lastEditAt = now; } // else the release below records a plain click
                  if (isDblClick) {
                    const g = gs.find((x) => x.id === hit)!;
                    const k = rect.width / u.ctx.canvas.width; // canvas px to client px
                    const b = g.hit.box;
                    o.onEditText?.(hit, annotationAnchorConversions(u, live(annotations.find((x) => x.id === hit)!), { px: g.hit.px, py: g.hit.py }), { box: { left: rect.left + b.left * k, top: rect.top + b.top * k, width: b.width * k, height: b.height * k }, alt: e.altKey });
                    return;
                  }

                  const a = annotations.find((x) => x.id === hit)!;
                  // A note whose text stands off its dot: grabbing the TEXT moves the text (its offset), grabbing the dot moves the dot.
                  const off = a.corner ? null : noteOffsetEm(a.look);
                  const grab = gs.find((x) => x.id === hit)!;
                  if (off && Math.hypot(grab.hit.px - downCanvas.x, grab.hit.py - downCanvas.y) > 8 * downCanvas.scale) {
                    const em = grab.layout.lineHeight / 1.3;
                    dragText = { id: hit, dx: off.dx, dy: off.dy };
                    const onMoveText = (ev: MouseEvent) => {
                      const now = canvasPointer(rect, ev.clientX - rect.left, ev.clientY - rect.top);
                      dragText = { id: hit, dx: off.dx + (now.x - downCanvas.x) / em, dy: off.dy - (now.y - downCanvas.y) / em };
                      u.redraw();
                    };
                    const onUpText = (ev: MouseEvent) => {
                      ownerDoc(u.over).removeEventListener(MOVE, onMoveText);
                      ownerDoc(u.over).removeEventListener(UP, onUpText);
                      const moved = Math.hypot(ev.clientX - rect.left - down.x, ev.clientY - rect.top - down.y) >= CLICK_PX;
                      lastClick = clickAfter(hit, moved, ev.timeStamp, now);
                      if (dragText && moved) commitOffset(dragText.id, dragText.dx, dragText.dy);
                      dragText = null;
                      u.redraw();
                      redrawSoon(u);
                    };
                    ownerDoc(u.over).addEventListener(MOVE, onMoveText);
                    ownerDoc(u.over).addEventListener(UP, onUpText);
                    return;
                  }
                  dragMove = { id: hit, x: a.x, y: a.y };
                  // posToVal expects CSS px relative to `over` (the plot area),
                  // not `root` — and the distinction MATTERS on log/reciprocal
                  // scales where posToVal isn't affine.
                  const overRect = over.getBoundingClientRect();
                  const onMoveEv = (ev: MouseEvent) => {
                    if (a.anchor === "page") {
                      // MAIN #21: a page annotation has no data scale to drag
                      // through — accumulate the delta in CANVAS px instead
                      // (reusing `rect`/`downCanvas`, the same root-relative
                      // canvas pointer already captured for hit-testing at
                      // mousedown) and convert to a FRACTION delta by dividing
                      // by the canvas dims, clamped by `clampPageXY` (the
                      // page-space analogue of `clampToCanvas`'s pad).
                      const nowCanvas = canvasPointer(rect, ev.clientX - rect.left, ev.clientY - rect.top);
                      const cw = u.ctx.canvas.width;
                      const chh = u.ctx.canvas.height;
                      const dx = cw > 0 ? (nowCanvas.x - downCanvas.x) / cw : 0;
                      const dy = chh > 0 ? (nowCanvas.y - downCanvas.y) / chh : 0;
                      const clampedPage = clampPageXY(a.x + dx, a.y + dy, cw, chh);
                      dragMove = { id: hit, x: clampedPage.x, y: clampedPage.y };
                      u.redraw();
                      return;
                    }
                    // Delta-based (not absolute posToVal-of-pointer): grabbing
                    // anywhere on the label keeps that grab point under the
                    // cursor, instead of snapping the dot to it. Clamped so the
                    // label can reach the margins but never leave the canvas.
                    // Each axis reads the pointer along ITS OWN direction (a turned plot runs X up the side).
                    const dxData = pointerVal(u, overRect, ev, "x") - pointerVal(u, overRect, e, "x");
                    const dyData = pointerVal(u, overRect, ev, "y") - pointerVal(u, overRect, e, "y");
                    const clamped = clampToCanvas(u, a.x + dxData, a.y + dyData, 6, { root: rect, over: overRect });
                    dragMove = { id: hit, x: clamped.x, y: clamped.y };
                    u.redraw();
                  };
                  const onUp = (ev: MouseEvent) => {
                    ownerDoc(u.over).removeEventListener(MOVE, onMoveEv);
                    ownerDoc(u.over).removeEventListener(UP, onUp);
                    const up = { x: ev.clientX - rect.left, y: ev.clientY - rect.top };
                    // A plain click (already selected via onSelect above, no
                    // actual drag) commits nothing — avoids a no-op store write
                    // + uPlot rebuild on every simple select click.
                    const moved = Math.hypot(up.x - down.x, up.y - down.y) >= CLICK_PX;
                    lastClick = clickAfter(hit, moved, ev.timeStamp, now); // only a press that was a click can start a double-click
                    if (dragMove && moved) {
                      o.onMove?.(dragMove.id, dragMove.x, dragMove.y);
                    }
                    dragMove = null;
                    u.redraw();
                    redrawSoon(u);
                  };
                  ownerDoc(u.over).addEventListener(MOVE, onMoveEv);
                  ownerDoc(u.over).addEventListener(UP, onUp);
                },
                { capture: true },
              );

              root.addEventListener(
                "contextmenu",
                (e: MouseEvent) => {
                  const rect = root.getBoundingClientRect();
                  const p = canvasPointer(rect, e.clientX - rect.left, e.clientY - rect.top);
                  const gs = geoms();
                  const hit = hitTestAnnotationBody(hitGeoms(gs), p, 8 * p.scale);
                  if (hit) {
                    e.preventDefault();
                    // stopImmediatePropagation: don't fall through to the plot's own
                    // menu NOR to a sibling shapesPlugin contextmenu listener sharing
                    // this same root (bug-hunt Bug 1).
                    e.stopImmediatePropagation();
                    o.onSelect?.(hit);
                    // MAIN #21: precompute the data<->page toggle conversion
                    // from the hit annotation's CURRENT on-canvas position —
                    // the React-side menu builder has no live uPlot instance
                    // to compute this itself (see AnnotationEditOpts.onContextMenu's doc).
                    const a = annotations.find((x) => x.id === hit)!;
                    const g = gs.find((x) => x.id === hit)!;
                    o.onContextMenu?.(hit, e.clientX, e.clientY, annotationAnchorConversions(u, live(a), { px: g.hit.px, py: g.hit.py }));
                  }
                },
                { capture: true },
              );
            }
          : undefined,
      draw: (u: uPlot) => {
        const { ctx } = u;
        // Visibility bound = the CANVAS, not the axes bbox: margin-placed
        // labels (dragged there in pointer mode) must stay visible — only a
        // truly off-canvas anchor (e.g. far off-range after a zoom) skips.
        const cw = ctx.canvas?.width ?? u.bbox.left + u.bbox.width;
        const chh = ctx.canvas?.height ?? u.bbox.top + u.bbox.height;
        ctx.save();
        ctx.fillStyle = color;
        ctx.textBaseline = "bottom";
        const boxes: { left: number; top: number; width: number; height: number }[] = [];
        noteBoxes.set(u, boxes);
        for (const a0 of annotations) {
          const k = plotRatio(u);
          const a = sized(live(a0), k);
          const layout = annotationLayout(u, a, fontAt(k), annotations);
          if (!layout) continue;
          const { px, py } = layout;
          const ownInk = readNoteLook(a.look)?.color ?? color; // an imported note's own colour (F-471)
          // On a turned plot `u` is the upright view, whose frame is the canvas turned: its x runs the canvas's HEIGHT, so the
          // anchor is tested in CANVAS pixels (the view's own transform, `viewToCanvas`; `canvasToView` is its inverse, not the same map), never against the
          // canvas's width, which culled an anchor near the top of a tall canvas early.
          const on = isTurned(u) ? viewToCanvas(u, px, py) : { x: px, y: py };
          if (on.x < 0 || on.x > cw || on.y < 0 || on.y > chh) continue;
          const turned = isTurned(u); // a turned plot draws its labels upright
          const ink = a0.id.startsWith("figann-") && a.text && (!a.frame || !!a.frame.fill) && !layout.rot && !turned && annotations.length <= 200 ? inkOverFill(ctx, annotationBox(layout), ownInk, a.frame?.fill) : ownInk; // legible on a light cell under a dark theme
          if (a.text && !layout.rot && !turned) boxes.push(annotationBox(layout));
          // The dot is not turned with the text; the frame and the text rows are (lib/annotationNoteDraw.ts).
          if (a.dot !== false && !layout.rows) {
            ctx.beginPath();
            ctx.arc(px, py, 3 * k, 0, Math.PI * 2);
            ctx.fill();
          }
          const halo = a0.id.startsWith("figann-") && a.text && !a.frame && !layout.rot ? noteHalo(u, annotationBox(layout), opts?.paperColor) : undefined; // an imported note that data or a tick crosses
          const keep = (halo || a.frame) && !layout.rot ? ticksIn(u, annotationBox(layout)) : undefined; // ticks a halo or a face must leave visible
          drawNoteBody(ctx, a, layout, { font: fontAt(k), ink, frameInk: color, paper: opts?.paperColor ?? "transparent", turn: !turned, halo, keep, unit: k });
          const lead = !turned ? noteLeader(layout, a) : null; // text moved off its dot: the thin line that joins them
          if (lead) drawLeader(ctx, lead, ownInk);
          // Selection outline + resize handle (pointer mode only).
          if (opts?.interactive && opts.selectedId === a0.id) {
            const selColor = opts.selectColor ?? color;
            const box = annotationBox(layout);
            withNoteTurn(ctx, layout, a.corner, () => {
              ctx.save();
              ctx.strokeStyle = selColor;
              ctx.lineWidth = k;
              ctx.setLineDash([3 * k, 2 * k]);
              ctx.strokeRect(box.left - 3 * k, box.top - 3 * k, Math.max(box.width, 6 * k) + 6 * k, box.height + 6 * k);
              ctx.setLineDash([]);
              const h =
                box.width > 0 ? { x: box.left + box.width, y: box.top + box.height } : { x: px + 10 * k, y: py + 10 * k };
              ctx.fillStyle = selColor;
              ctx.fillRect(h.x - 3 * k, h.y - 3 * k, 6 * k, 6 * k);
              ctx.restore();
            }, !turned);
          }
        }
        ctx.restore();
      },
    },
  };
}

// the room under the plot for an imported note below the axis rides this chunk, which every plot with a note loads (lib/noteRoom)
export { withNoteRoom } from "./noteRoom";
