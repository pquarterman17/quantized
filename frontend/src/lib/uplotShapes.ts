// Drawn shapes on the plot (MAIN #27: arrow/line/rect/ellipse) — the draw
// pass renders every shape at its live geometry (data or page anchor, see
// `shapeLayout`); the pointer-mode `ready` hook composes TWO independent
// gestures, mutually exclusive per mousedown:
//   1. DRAW-NEW-SHAPE (`opts.drawKind` non-null): a capture-phase drag
//      anywhere on the canvas creates a new shape of that kind, live-
//      previewed, committed once on release via `onDrawCommit` — a plain
//      click (no drag) commits nothing, so the mode stays active for a
//      retry (the caller's `useShapeDraw` hook owns the "text box" click-
//      to-place special case; this plugin only ever emits Shape geometry).
//   2. SELECT/EDIT (`opts.interactive`): click-select / drag-move / handle-
//      drag reshape / right-click menu for EXISTING shapes — the same
//      capture-phase-beats-box-zoom + commit-once-on-release pattern
//      `uplotOverlays.annotationPlugin`/`refLinePlugin` use (see their
//      headers for the full reasoning; not repeated here).
// Hit-test geometry lives in `shapeHit.ts` (pure, canvas-stub-free — see its
// header); canvas-frame pointer conversion reuses `annotationHit.ts`'s
// `overPointerToCanvas`/`canvasToOverCss` — the DPR bug class documented
// there is NOT reimplemented here.
//
// Z-order: `uplotOpts.buildOpts` registers this plugin BETWEEN refLinePlugin
// and annotationPlugin, so shapes draw above series/ref-lines but below
// annotation TEXT (MAIN #27's spec) — plugin `draw` hooks paint in
// registration order, later = on top.

import type uPlot from "uplot";

import { canvasToOverCss, claimCursor, cursorClaimed, overPointerToCanvas } from "./annotationHit";
import { CLICK_PX } from "./pointGesture";
import { handlesInCanvas, overlayFrame, reshapeHandle, shapeGeoms, type ShapeGeoms } from "./turnedOverlayHit";
import { moveShapePoints } from "./shapeMove";
import { pointerOff, pointerVal } from "./uplotPointerPx";
import { drawOneShape, scaledShapeStyle, shapeDrawStyle } from "./shapeDraw";
import { plotRatio } from "./plotRatio";
import {
  hitTestShapeBody,
  shapeHandles,
  shapeReshapeFields,
} from "./shapeHit";
import type { Shape } from "./types";
import { armOf, defaultMeasureWidth, drawMeasureShape, isMeasureKind } from "./uplotMeasureShapes";
import { runShapeDraw, type DrawLive } from "./shapeDrawGesture";
import { DEFAULT_SHAPE_WIDTH, defaultShapeOpacity, resolveShapeFill, resolveShapeOpacity, resolveShapeStroke, shapeDashArray } from "./shapeLook";
import { canvasPxToPageXY, clampToCanvas, overCssToData, pageViewPx, pageXYToCanvasPx, shapeOffLog } from "./annotationGeometry";
import { figureFont } from "./figureFont";
import { ownerDoc } from "./ownDocument";

export { DEFAULT_SHAPE_WIDTH, defaultShapeOpacity, resolveShapeFill, resolveShapeOpacity, resolveShapeStroke, shapeDashArray };

/** One shape's on-canvas geometry — the SINGLE implementation shared by the
 *  draw pass and the pointer-mode hit-test/selection outline (same "one
 *  geometry source" discipline as `uplotOverlays.annotationLayout` — see
 *  its header). Null for a non-finite endpoint (skip, matching every other
 *  overlay's convention). */
export interface ShapeLayout {
  x1: number;
  y1: number;
  x2: number;
  y2: number;
  x3?: number;
  y3?: number;
}
export function shapeLayout(
  u: Pick<uPlot, "valToPos" | "ctx" | "bbox"> & Partial<Pick<uPlot, "scales">>,
  shape: Pick<Shape, "x1" | "y1" | "x2" | "y2" | "x3" | "y3" | "anchor">,
): ShapeLayout | null {
  if (![shape.x1, shape.y1, shape.x2, shape.y2].every(Number.isFinite)) return null;
  if (shape.anchor === "page") {
    const canvasW = u.ctx.canvas?.width ?? u.bbox.left + u.bbox.width;
    const canvasH = u.ctx.canvas?.height ?? u.bbox.top + u.bbox.height;
    const p1 = pageViewPx(u, pageXYToCanvasPx({ x: shape.x1, y: shape.y1 }, canvasW, canvasH));
    const p2 = pageViewPx(u, pageXYToCanvasPx({ x: shape.x2, y: shape.y2 }, canvasW, canvasH));
    return { x1: p1.x, y1: p1.y, x2: p2.x, y2: p2.y };
  }
  if (shapeOffLog(u, shape)) return null; // a zero or negative value on a log axis has no place (F-505)
  return {
    x1: u.valToPos(shape.x1, "x", true),
    y1: u.valToPos(shape.y1, "y", true),
    x2: u.valToPos(shape.x2, "x", true),
    y2: u.valToPos(shape.y2, "y", true),
    ...(shape.x3 !== undefined && shape.y3 !== undefined
      ? { x3: u.valToPos(shape.x3, "x", true), y3: u.valToPos(shape.y3, "y", true) }
      : {}),
  };
}

/** A shape's data<->page anchor conversion (MAIN #27, mirrors
 *  `uplotOverlays.annotationAnchorConversions`) — both endpoints, computed
 *  from the shape's CURRENT on-canvas position regardless of its CURRENT
 *  anchor. The object-menu toggle (`useShapeEdit`) picks whichever
 *  direction matches the requested pin, so the shape's on-screen position
 *  never jumps when the anchor flips. */
export interface ShapeAnchorConversion {
  /** A many-point shape's points in this anchor (lib/uplotPolyShapes); absent for the plain kinds. */
  pts?: [number, number][];
  x1: number;
  y1: number;
  x2: number;
  y2: number;
}
export function shapeAnchorConversions(
  u: Pick<uPlot, "ctx" | "posToVal" | "root" | "over"> & Partial<Pick<uPlot, "scales">>,
  layout: ShapeLayout,
): { toPage: ShapeAnchorConversion; toData: ShapeAnchorConversion } {
  const canvasW = u.ctx.canvas?.width ?? 0;
  const canvasH = u.ctx.canvas?.height ?? 0;
  const p1 = canvasPxToPageXY(layout.x1, layout.y1, canvasW, canvasH);
  const p2 = canvasPxToPageXY(layout.x2, layout.y2, canvasW, canvasH);
  const rootRect = u.root.getBoundingClientRect();
  const overRect = u.over.getBoundingClientRect();
  const frame = { width: canvasW, height: canvasH };
  const o1 = canvasToOverCss({ x: layout.x1, y: layout.y1 }, frame, rootRect, overRect);
  const o2 = canvasToOverCss({ x: layout.x2, y: layout.y2 }, frame, rootRect, overRect);
  const [d1, d2] = [overCssToData(u, o1), overCssToData(u, o2)]; // a turned plot reads X down the side
  return {
    toPage: { x1: p1.x, y1: p1.y, x2: p2.x, y2: p2.y },
    toData: { x1: d1.x, y1: d1.y, x2: d2.x, y2: d2.y },
  };
}

let lastShapeClick: { id: string | null; time: number } = { id: null, time: 0 };
/** Forget the last click (tests). */
export const resetShapeClick = (): void => { lastShapeClick = { id: null, time: 0 }; };

export interface ShapeEditOpts {
  /** Non-null id draws a selection outline + handles for that ONE shape. */
  selectedId?: string | null;
  /** Wires the select/move/reshape/menu handlers below. */
  interactive?: boolean;
  selectColor?: string;
  onSelect?: (id: string | null) => void;
  /** Commit a completed body-drag move: the shape's NEW endpoints (+ `arm`, an angle's second arm, carried along). */
  onMove?: (id: string, x1: number, y1: number, x2: number, y2: number, arm?: { x3: number; y3: number }) => void;
  /** Commit a completed handle-drag reshape (see `shapeHit.shapeReshapeFields`
   *  for which fields a given handle index patches). */
  onReshape?: (id: string, patch: Partial<Pick<Shape, "x1" | "y1" | "x2" | "y2" | "x3" | "y3" | "pts">>) => void;
  onContextMenu?: (
    id: string,
    clientX: number,
    clientY: number,
    conv: { toPage: ShapeAnchorConversion; toData: ShapeAnchorConversion },
  ) => void;
  /** A double-click on a shape: opens its popup. `conv` is the data<->page conversion of where it stands. */
  onOpen?: (id: string, conv: { toPage: ShapeAnchorConversion; toData: ShapeAnchorConversion }) => void;
  /** Non-null while a shape-DRAWING mode is active (dock flyout / Insert
   *  menu pick) — a drag anywhere on the canvas creates a new shape of this
   *  kind, independent of `interactive`/the toolbar tool (composes like
   *  peakWizardEdit/anchorEdit). Always drags in DATA coords — a page-pin is
   *  a later right-click action, matching annotations. `"textbox"` isn't a
   *  `Shape` kind — the plugin treats it identically to a real kind for the
   *  GESTURE (so the click is captured on this same path instead of falling
   *  through to whatever tool is active), except it commits on ANY click
   *  (no drag needed — a text box is a POINT placement) and draws no live
   *  preview; `useShapeDraw` (the store-level caller) is what actually
   *  creates an annotation instead of a shape for this kind. */
  drawKind?: Shape["kind"] | "textbox" | null;
  /** Commit a completed draw gesture: movement >= CLICK_PX for a real shape
   *  kind, ANY click (including zero movement) for `"textbox"`. */
  onDrawCommit?: (
    kind: Shape["kind"] | "textbox", x1: number, y1: number, x2: number, y2: number,
    extra?: Partial<Pick<Shape, "x3" | "y3" | "length" | "orient" | "pts">>,
  ) => void;
  /** The plot's base CSS font, for the measurement labels. */
  font?: string;
}

export function shapesPlugin(shapes: Shape[], inkColor: string, opts?: ShapeEditOpts): uPlot.Plugin {
  // Live overrides while a pointer-mode gesture owns the pointer (plugin-
  // local canvas redraw only; the store commits ONCE on release) — same
  // pattern as annotationPlugin's `dragMove`/`dragResize`.
  let dragMove: { id: string; x1: number; y1: number; x2: number; y2: number; x3?: number; y3?: number } | null = null;
  let dragReshape: { id: string; patch: Partial<Pick<Shape, "x1" | "y1" | "x2" | "y2" | "x3" | "y3">> } | null = null;
  let drawLive: DrawLive | null = null;
  let destroyed = false;

  const redrawSoon = (u: uPlot) =>
    requestAnimationFrame(() => {
      if (!destroyed) u.redraw();
    });

  const live = (s: Shape): Shape => {
    if (dragMove?.id === s.id) {
      // an angle's second arm rides along with the move (moved with the rest, in pixels: lib/shapeMove)
      const arm = dragMove.x3 !== undefined && dragMove.y3 !== undefined ? { x3: dragMove.x3, y3: dragMove.y3 } : {};
      return { ...s, x1: dragMove.x1, y1: dragMove.y1, x2: dragMove.x2, y2: dragMove.y2, ...arm };
    }
    if (dragReshape?.id === s.id) return { ...s, ...dragReshape.patch };
    return s;
  };

  return {
    hooks: {
      destroy: () => {
        destroyed = true;
      },
      ready:
        opts?.interactive || opts?.drawKind
          ? (u: uPlot) => {
              const root = u.root;
              const over = u.over;
              const o = opts;

              // Draw mode wants a crosshair over the WHOLE plot, independent
              // of hover position (unlike select mode's hover-dependent
              // move/default cursor below) — set once, since this hook only
              // (re)runs when a fresh uPlot instance picks up a NEW
              // `drawKind` (PlotViewport rebuilds on that dependency).
              if (o?.drawKind) {
                root.style.cursor = "crosshair";
                over.style.cursor = "crosshair";
              }

              const canvasPointer = (rect: DOMRect, cssX: number, cssY: number) =>
                overPointerToCanvas(
                  { left: 0, top: 0, width: u.ctx.canvas.width, height: u.ctx.canvas.height },
                  rect,
                  cssX,
                  cssY,
                );

              // `geom` is in canvas px (what the pointer is compared with); on a turned plot it comes through the upright view.
              type Geom = ShapeGeoms[number];
              const geoms = (): Geom[] => shapeGeoms(u, shapes.map(live), shapeLayout);
              const handlesFor = (id: string, gs: Geom[]) => {
                const g = gs.find((x) => x.id === id);
                return g ? handlesInCanvas(shapeHandles(g.view.kind, g.view), overlayFrame(u)) : [];
              };

              const setCursor = (c: string) => {
                root.style.cursor = c === "default" ? "" : c;
                over.style.cursor = c;
              };

              // ── DRAW-NEW-SHAPE mode ──────────────────────────────────────
              root.addEventListener(
                "mousedown",
                (e: MouseEvent) => {
                  if (e.button !== 0 || !o?.drawKind) return;
                  e.preventDefault();
                  // stopImmediatePropagation (not just stopPropagation): annotationPlugin may ALSO listen on this same
                  // root, and plain stopPropagation() does NOT stop a sibling listener on the SAME node (bug-hunt Bug 1).
                  e.stopImmediatePropagation();
                  runShapeDraw(u, e, o.drawKind, { setLive: (d) => (drawLive = d), commit: o.onDrawCommit, redrawSoon });
                },
                { capture: true },
              );

              if (!o?.interactive) return;

              root.addEventListener("mousemove", (e: MouseEvent) => {
                if (o.drawKind || dragMove || dragReshape) return;
                const rect = root.getBoundingClientRect();
                const p = canvasPointer(rect, e.clientX - rect.left, e.clientY - rect.top);
                const gs = geoms();
                const selId = o.selectedId ?? null;
                if (selId) {
                  const hs = handlesFor(selId, gs);
                  const hit = hs.some((h) => Math.hypot(h.x - p.x, h.y - p.y) <= 8 * p.scale);
                  if (hit) {
                    setCursor("nwse-resize");
                    claimCursor(e);
                    return;
                  }
                }
                // Bug 2: only WRITE a cursor on our own positive hit, or on a
                // miss that no earlier same-event listener already claimed
                // (this plugin registers on root BEFORE annotationPlugin —
                // see claimCursor's doc — so THIS branch is normally the one
                // performing the baseline "nothing hit anywhere" reset).
                if (hitTestShapeBody(gs.map((g) => g.geom), p, 8 * p.scale)) {
                  setCursor("move");
                  claimCursor(e);
                } else if (!cursorClaimed(e)) {
                  setCursor("default");
                }
              });

              root.addEventListener(
                "mousedown",
                (e: MouseEvent) => {
                  if (e.button !== 0 || o.drawKind) return;
                  const rect = root.getBoundingClientRect();
                  const down = { x: e.clientX - rect.left, y: e.clientY - rect.top };
                  const downCanvas = canvasPointer(rect, down.x, down.y);
                  const gs = geoms();
                  const selId = o.selectedId ?? null;
                  const hs = selId ? handlesFor(selId, gs) : [];
                  const handleIdx = hs.findIndex((h) => Math.hypot(h.x - downCanvas.x, h.y - downCanvas.y) <= 8 * downCanvas.scale);

                  if (selId && handleIdx >= 0) {
                    e.preventDefault();
                    // stopImmediatePropagation: see the DRAW-NEW-SHAPE mousedown
                    // handler's doc above (bug-hunt Bug 1) — this branch owns the
                    // reshape gesture and must not let it reach annotationPlugin's
                    // sibling listener on the same root.
                    e.stopImmediatePropagation();
                    const s = shapes.find((x) => x.id === selId)!;
                    const { xField, yField } = shapeReshapeFields(s.kind, reshapeHandle(overlayFrame(u), s, handleIdx));
                    const overRect = over.getBoundingClientRect();
                    const onMoveEv = (ev: MouseEvent) => {
                      const patch: Partial<Pick<Shape, "x1" | "y1" | "x2" | "y2" | "x3" | "y3">> = {};
                      if (s.anchor === "page") {
                        const nowCanvas = canvasPointer(rect, ev.clientX - rect.left, ev.clientY - rect.top);
                        const cw = u.ctx.canvas.width;
                        const chh = u.ctx.canvas.height;
                        const page = cw > 0 && chh > 0 ? { x: nowCanvas.x / cw, y: nowCanvas.y / chh } : { x: s[xField] ?? 0, y: s[yField] ?? 0 };
                        patch[xField] = Math.min(1, Math.max(0, page.x));
                        patch[yField] = Math.min(1, Math.max(0, page.y));
                      } else {
                        // Bug 3: clamp the reshaped endpoint so a far off-canvas
                        // drag can't commit coords unreachable by a later click
                        // (mirrors annotationPlugin's dot-drag clamp — shared
                        // via uplotOverlays.clampToCanvas).
                        const c = clampToCanvas(u, pointerVal(u, overRect, ev, "x"), pointerVal(u, overRect, ev, "y"), 6, { root: rect, over: overRect });
                        patch[xField] = c.x;
                        patch[yField] = c.y;
                      }
                      dragReshape = { id: selId, patch };
                      u.redraw();
                    };
                    const onUp = (ev: MouseEvent) => {
                      ownerDoc(u.over).removeEventListener("mousemove", onMoveEv);
                      ownerDoc(u.over).removeEventListener("mouseup", onUp);
                      const up = { x: ev.clientX - rect.left, y: ev.clientY - rect.top };
                      if (dragReshape && Math.hypot(up.x - down.x, up.y - down.y) >= CLICK_PX) {
                        o.onReshape?.(dragReshape.id, dragReshape.patch);
                      }
                      dragReshape = null;
                      u.redraw();
                      redrawSoon(u);
                    };
                    ownerDoc(u.over).addEventListener("mousemove", onMoveEv);
                    ownerDoc(u.over).addEventListener("mouseup", onUp);
                    return;
                  }

                  const hit = hitTestShapeBody(gs.map((g) => g.geom), downCanvas, 8 * downCanvas.scale);
                  if (hit == null) {
                    // Empty canvas: don't block uPlot's own drag (box zoom).
                    const onUp = (ev: MouseEvent) => {
                      ownerDoc(u.over).removeEventListener("mouseup", onUp);
                      const up = { x: ev.clientX - rect.left, y: ev.clientY - rect.top };
                      if (Math.hypot(up.x - down.x, up.y - down.y) < CLICK_PX) o.onSelect?.(null);
                    };
                    ownerDoc(u.over).addEventListener("mouseup", onUp);
                    return;
                  }

                  e.preventDefault();
                  // stopImmediatePropagation: see the DRAW-NEW-SHAPE mousedown
                  // handler's doc above (bug-hunt Bug 1) — a shape-body click
                  // must not also reach annotationPlugin's sibling listener on
                  // the same root (which would otherwise treat it as an
                  // empty-canvas click and deselect/reset-view).
                  e.stopImmediatePropagation();
                  o.onSelect?.(hit);
                  // A double-click opens the shape's popup (plan item 56). The last click is kept outside the plugin: selecting
                  // a shape rebuilds the plot, and the rebuilt plugin must still know the click before it.
                  const now = e.timeStamp; // the event's own time: a slow redraw between two clicks must not turn them into two single clicks
                  const dbl = lastShapeClick.id === hit && now - lastShapeClick.time < 400;
                  if (dbl) lastShapeClick = { id: null, time: 0 }; // else the release below records a plain click
                  if (dbl && o.onOpen) {
                    o.onOpen(hit, shapeAnchorConversions(u, gs.find((x) => x.id === hit)!.geom));
                    return;
                  }
                  const s = shapes.find((x) => x.id === hit)!;
                  dragMove = { id: hit, x1: s.x1, y1: s.y1, x2: s.x2, y2: s.y2 };
                  const overRect = over.getBoundingClientRect();
                  const gesture = { root: rect, over: overRect }; // read before the rebuild a selection causes
                  // ONE offset in pixels for every point (an angle's arm included), limited as a whole against the canvas: a log or probability
                  // axis keeps the object's size, and an object against the edge keeps its form (lib/shapeMove).
                  const pts: [number, number][] = [[s.x1, s.y1], [s.x2, s.y2], ...(s.x3 !== undefined && s.y3 !== undefined ? [[s.x3, s.y3] as [number, number]] : [])];
                  const [cw, chh] = [u.ctx.canvas.width, u.ctx.canvas.height];
                  const scale = rect.width > 0 ? cw / rect.width : 1;
                  const onMoveEv = (ev: MouseEvent) => {
                    const nowCanvas = canvasPointer(rect, ev.clientX - rect.left, ev.clientY - rect.top);
                    const delta = s.anchor === "page"
                      ? { x: cw > 0 ? (nowCanvas.x - downCanvas.x) / cw : 0, y: chh > 0 ? (nowCanvas.y - downCanvas.y) / chh : 0 }
                      : { x: (pointerOff(u, overRect, ev, "x") - pointerOff(u, overRect, e, "x")) * scale, y: (pointerOff(u, overRect, ev, "y") - pointerOff(u, overRect, e, "y")) * scale };
                    const [p1, p2, p3] = moveShapePoints(u, pts, s.anchor, delta, gesture);
                    dragMove = { id: hit, x1: p1![0], y1: p1![1], x2: p2![0], y2: p2![1], ...(p3 ? { x3: p3[0], y3: p3[1] } : {}) };
                    u.redraw();
                  };
                  const onUp = (ev: MouseEvent) => {
                    ownerDoc(u.over).removeEventListener("mousemove", onMoveEv);
                    ownerDoc(u.over).removeEventListener("mouseup", onUp);
                    const up = { x: ev.clientX - rect.left, y: ev.clientY - rect.top };
                    const moved = Math.hypot(up.x - down.x, up.y - down.y) >= CLICK_PX;
                    lastShapeClick = moved ? { id: null, time: 0 } : { id: hit, time: ev.timeStamp }; // only a press that was a click can start a double-click
                    if (dragMove && moved) {
                      o.onMove?.(dragMove.id, dragMove.x1, dragMove.y1, dragMove.x2, dragMove.y2, armOf(live(shapes.find((x) => x.id === dragMove!.id)!)));
                    }
                    dragMove = null;
                    u.redraw();
                    redrawSoon(u);
                  };
                  ownerDoc(u.over).addEventListener("mousemove", onMoveEv);
                  ownerDoc(u.over).addEventListener("mouseup", onUp);
                },
                { capture: true },
              );

              root.addEventListener(
                "contextmenu",
                (e: MouseEvent) => {
                  const rect = root.getBoundingClientRect();
                  const p = canvasPointer(rect, e.clientX - rect.left, e.clientY - rect.top);
                  const gs = geoms();
                  const hit = hitTestShapeBody(gs.map((g) => g.geom), p, 8 * p.scale);
                  if (hit) {
                    e.preventDefault();
                    // stopImmediatePropagation: don't fall through to the plot's own
                    // menu NOR to a sibling annotationPlugin contextmenu listener
                    // sharing this same root (bug-hunt Bug 1).
                    e.stopImmediatePropagation();
                    o.onSelect?.(hit);
                    const g = gs.find((x) => x.id === hit)!;
                    o.onContextMenu?.(hit, e.clientX, e.clientY, shapeAnchorConversions(u, g.geom));
                  }
                },
                { capture: true },
              );
            }
          : undefined,
      draw: (u: uPlot) => {
        const { ctx } = u;
        const k = plotRatio(u); // canvas px per CSS px: every length below is sized in CSS px
        for (const s0 of shapes) {
          const s = live(s0);
          const l = shapeLayout(u, s);
          if (!l) continue;
          const style = shapeDrawStyle(s, inkColor);
          if (isMeasureKind(s.kind)) drawMeasureShape(u, ctx, s, l, { ...style, width: s.width ?? defaultMeasureWidth(s.kind) }, opts?.font ?? figureFont(11)); // sized by k inside
          else drawOneShape(ctx, s.kind, l, scaledShapeStyle(style, k));
          if (opts?.interactive && opts.selectedId === s0.id) {
            const selColor = opts.selectColor ?? inkColor;
            ctx.save();
            ctx.strokeStyle = selColor;
            ctx.fillStyle = selColor;
            ctx.lineWidth = k;
            ctx.setLineDash([3 * k, 2 * k]);
            const x = Math.min(l.x1, l.x2) - 4 * k;
            const y = Math.min(l.y1, l.y2) - 4 * k;
            const w = Math.abs(l.x2 - l.x1) + 8 * k;
            const h = Math.abs(l.y2 - l.y1) + 8 * k;
            ctx.strokeRect(x, y, w, h);
            ctx.setLineDash([]);
            for (const h2 of shapeHandles(s.kind, l)) {
              ctx.fillRect(h2.x - 3 * k, h2.y - 3 * k, 6 * k, 6 * k);
            }
            ctx.restore();
          }
        }
        // Live preview of an in-progress DRAW gesture — always full opacity/
        // dashed so it reads as a "not yet committed" ghost. "textbox" has
        // no shape preview (it's a point placement, committed on click —
        // see the mousedown handler's doc).
        if (drawLive && drawLive.kind !== "textbox") {
          const l = shapeLayout(u, drawLive);
          if (l && isMeasureKind(drawLive.kind)) {
            drawMeasureShape(u, ctx, { id: "", ...drawLive } as Shape, l, { stroke: inkColor, opacity: 1, width: defaultMeasureWidth(drawLive.kind), dash: [4, 3] }, opts?.font ?? figureFont(11));
          } else if (l) {
            drawOneShape(ctx, drawLive.kind, l, scaledShapeStyle({
              stroke: inkColor,
              fill: drawLive.kind === "rect" || drawLive.kind === "ellipse" ? inkColor : "transparent",
              opacity: defaultShapeOpacity(drawLive.kind),
              width: DEFAULT_SHAPE_WIDTH,
              dash: [4, 3],
            }, k));
          }
        }
      },
    },
  };
}
