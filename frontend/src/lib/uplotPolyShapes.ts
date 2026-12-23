// The uPlot plugin of the many-point shapes (polyline, polygon, curve, freehand: plan item 56, P75): drawing them (click points, a
// double-click or Enter ends, freehand by dragging), selecting, moving the whole object, dragging one point, the popup by a
// double-click, and the right-click menu. It lives beside `uplotShapes.ts` (registered BEFORE it, so a press on one of these shapes is
// its own and the plain-shape plugin never sees it); the painting is `lib/shapePolyDraw.ts`, which takes a coordinate mapper and so
// serves other stages too. State is per plugin instance: a drawing that has begun when the tool is left (Escape) leaves nothing behind.
import type uPlot from "uplot";

import { canvasToOverCss, claimCursor, cursorClaimed, overPointerToCanvas } from "./annotationHit";
import { canvasPxToPageXY, clampToCanvas, overCssToData } from "./annotationGeometry";
import { CLICK_PX } from "./pointGesture";
import { scaledShapeStyle, shapeDrawStyle } from "./shapeDraw";
import { plotRatio } from "./plotRatio";
import { canvasPoints, drawPolyShape, type PointMapper } from "./shapePolyDraw";
import { distToSegment, flatten, insidePolygon, isPolyKind, minPoints, pathSegments, thinStroke, type Pt, type PolyKind } from "./shapePath";
import { DEFAULT_SHAPE_WIDTH, defaultShapeOpacity } from "./shapeLook";
import { moveShapePoints } from "./shapeMove";
import { pointerOff, pointerVal } from "./uplotPointerPx";
import { overlayFrame } from "./turnedOverlayHit";
import { shapeLayout, type ShapeAnchorConversion, type ShapeEditOpts } from "./uplotShapes";
import type { Shape } from "./types";
import { ownerDoc } from "./ownDocument";

type Conv = { toPage: ShapeAnchorConversion & { pts: [number, number][] }; toData: ShapeAnchorConversion & { pts: [number, number][] } };

export interface PolyOpts extends Omit<ShapeEditOpts, "onReshape" | "onContextMenu" | "onOpen"> {
  onContextMenu?: (id: string, clientX: number, clientY: number, conv: Conv) => void;
  /** A double-click on a shape: its popup. */
  onOpen?: (id: string, conv: Conv) => void;
  /** A finished point drag or body move: the shape's new points (and first / last as `x1`..`y2`). */
  onReshape?: (id: string, patch: Pick<Shape, "pts" | "x1" | "y1" | "x2" | "y2">) => void;
}

const ends = (pts: readonly Pt[]): Pick<Shape, "x1" | "y1" | "x2" | "y2"> => ({ x1: pts[0]![0], y1: pts[0]![1], x2: pts[pts.length - 1]![0], y2: pts[pts.length - 1]![1] });
let lastPolyClick: { id: string | null; time: number } = { id: null, time: 0 };

export function polyShapesPlugin(all: Shape[], inkColor: string, opts?: PolyOpts): uPlot.Plugin {
  const shapes = all.filter((s) => isPolyKind(s.kind) && s.pts);
  const drawKind = isPolyKind(opts?.drawKind) ? opts!.drawKind : null;
  let dragPts: { id: string; pts: [number, number][] } | null = null;
  let drawing: { kind: PolyKind; pts: [number, number][]; cursor: [number, number] | null; stroke: Pt[] } | null = null;
  let destroyed = false;
  let onKey: ((e: KeyboardEvent) => void) | null = null;
  let keyDoc: Document = document; // the document the key listener went on

  const redrawSoon = (u: uPlot) => requestAnimationFrame(() => { if (!destroyed) u.redraw(); });
  const ptsOf = (s: Shape): [number, number][] => (dragPts?.id === s.id ? dragPts.pts : s.pts!);
  /** A shape point as view px (the frame the draw hook paints in); null when it has no place (a zero on a log axis). */
  const viewMapper = (u: uPlot, anchor: Shape["anchor"]): PointMapper => (p) => {
    const l = shapeLayout(u, { x1: p[0], y1: p[1], x2: p[0], y2: p[1], anchor });
    return l ? [l.x1, l.y1] : null;
  };

  return {
    hooks: {
      destroy: () => {
        destroyed = true;
        if (onKey) keyDoc.removeEventListener("keydown", onKey);
      },
      ready:
        opts?.interactive || drawKind
          ? (u: uPlot) => {
              const root = u.root;
              const over = u.over;
              const o = opts!;
              const fr = () => overlayFrame(u);
              const canvasPointer = (rect: DOMRect, cssX: number, cssY: number) =>
                overPointerToCanvas({ left: 0, top: 0, width: u.ctx.canvas.width, height: u.ctx.canvas.height }, rect, cssX, cssY);
              /** A shape's points as canvas px (what the pointer is compared with). */
              const canvasPts = (s: Shape): Pt[] | null => {
                const f = fr();
                const view = canvasPoints({ ...s, pts: ptsOf(s) }, viewMapper(f.lu, s.anchor));
                return view && view.map((p) => { const q = f.at(p[0], p[1]); return [q.x, q.y] as Pt; });
              };
              const hitBody = (s: Shape, p: Pt, tol: number): boolean => {
                const px = canvasPts(s);
                if (!px) return false;
                const flat = flatten(pathSegments(s.kind as PolyKind, px));
                if (s.kind === "polygon" && insidePolygon(p, flat)) return true;
                const line = s.kind === "polygon" ? [...flat, flat[0]!] : flat;
                return line.some((a, i) => i > 0 && distToSegment(p, line[i - 1]!, a) <= tol);
              };
              const topHit = (p: Pt, tol: number): Shape | null => [...shapes].reverse().find((s) => hitBody(s, p, tol)) ?? null;
              const handleAt = (s: Shape, p: Pt, tol: number): number => (s.kind === "freehand" ? -1 : (canvasPts(s) ?? []).findIndex((q) => Math.hypot(q[0] - p[0], q[1] - p[1]) <= tol));
              const conv = (s: Shape): Conv => {
                const px = canvasPts(s) ?? [];
                const [cw, chh] = [u.ctx.canvas.width, u.ctx.canvas.height];
                const [rootRect, overRect] = [root.getBoundingClientRect(), over.getBoundingClientRect()];
                const page = px.map((q) => { const g = canvasPxToPageXY(q[0], q[1], cw, chh); return [g.x, g.y] as [number, number]; });
                const data = px.map((q) => { const c = canvasToOverCss({ x: q[0], y: q[1] }, { width: cw, height: chh }, rootRect, overRect); const d = overCssToData(u, c); return [d.x, d.y] as [number, number]; });
                return { toPage: { ...ends(page), pts: page }, toData: { ...ends(data), pts: data } };
              };
              const setCursor = (c: string) => { root.style.cursor = c === "default" ? "" : c; over.style.cursor = c; };

              // ── drawing ──
              /** A finished drawing goes out as a plain shape commit whose extra is the points (first and last as its two ends). */
              const commit = (kind: PolyKind, pts: [number, number][]) => o.onDrawCommit?.(kind, ...[pts[0]![0], pts[0]![1], pts[pts.length - 1]![0], pts[pts.length - 1]![1]] as [number, number, number, number], { pts });
              if (drawKind) {
                root.style.cursor = over.style.cursor = "crosshair";
                const finish = () => {
                  const d = drawing;
                  if (d && d.pts.length > 1 && d.pts[d.pts.length - 1]!.every((v, i) => v === d.pts[d.pts.length - 2]![i])) d.pts.pop(); // a press that repeats the last point
                  if (!d || d.pts.length < minPoints(d.kind)) return; // too few points: the drawing waits for more
                  drawing = null;
                  u.redraw();
                  commit(d.kind, d.pts);
                };
                onKey = (e) => { if (e.key === "Enter" && drawing) { e.preventDefault(); finish(); } };
                keyDoc = ownerDoc(u.over);
                keyDoc.addEventListener("keydown", onKey);
                let lastClick = { x: 0, y: 0, t: 0 };
                root.addEventListener("mousemove", (e) => {
                  if (!drawing || drawing.kind === "freehand") return;
                  const ov = over.getBoundingClientRect();
                  drawing.cursor = [pointerVal(u, ov, e, "x"), pointerVal(u, ov, e, "y")];
                  u.redraw();
                });
                root.addEventListener("mousedown", (e: MouseEvent) => {
                  if (e.button !== 0) return;
                  e.preventDefault();
                  e.stopImmediatePropagation();
                  const ov = over.getBoundingClientRect();
                  const rect = root.getBoundingClientRect();
                  const here: [number, number] = [pointerVal(u, ov, e, "x"), pointerVal(u, ov, e, "y")];
                  const px = { x: e.clientX - rect.left, y: e.clientY - rect.top };
                  if (drawKind === "freehand") {
                    const c0 = clampToCanvas(u, here[0], here[1], 6, { root: rect, over: ov });
                    drawing = { kind: "freehand", pts: [[c0.x, c0.y]], cursor: null, stroke: [[px.x, px.y]] };
                    const move = (ev: MouseEvent) => {
                      if (!drawing) return;
                      drawing.stroke.push([ev.clientX - rect.left, ev.clientY - rect.top]);
                      const c = clampToCanvas(u, pointerVal(u, ov, ev, "x"), pointerVal(u, ov, ev, "y"), 6, { root: rect, over: ov });
                      drawing.pts.push([c.x, c.y]);
                      u.redraw();
                    };
                    const up = () => {
                      ownerDoc(u.over).removeEventListener("mousemove", move);
                      ownerDoc(u.over).removeEventListener("mouseup", up);
                      const d = drawing;
                      if (d && Math.hypot(d.stroke[d.stroke.length - 1]![0] - px.x, d.stroke[d.stroke.length - 1]![1] - px.y) >= CLICK_PX) {
                        // thin in px, keep the data of the points that survive
                        const keep = new Set(thinStroke(d.stroke).map((p) => d.stroke.indexOf(p)));
                        d.pts = d.pts.filter((_, i) => keep.has(i));
                        drawing = d;
                        const out = d.pts;
                        drawing = null;
                        commit("freehand", out);
                      } else drawing = null;
                      u.redraw();
                      redrawSoon(u);
                    };
                    ownerDoc(u.over).addEventListener("mousemove", move);
                    ownerDoc(u.over).addEventListener("mouseup", up);
                    return;
                  }
                  // click kinds: a second press on the same spot within 400 ms is the double-click that ends
                  const dbl = drawing && e.timeStamp - lastClick.t < 400 && Math.hypot(px.x - lastClick.x, px.y - lastClick.y) < CLICK_PX;
                  lastClick = { x: px.x, y: px.y, t: e.timeStamp };
                  if (dbl) return finish();
                  const c = clampToCanvas(u, here[0], here[1], 6, { root: rect, over: ov });
                  drawing = { kind: drawKind, pts: [...(drawing?.pts ?? []), [c.x, c.y]], cursor: null, stroke: [] };
                  u.redraw();
                }, { capture: true });
              }

              if (!o.interactive) return;

              // ── select, move, reshape, popup, menu ──
              root.addEventListener("mousemove", (e: MouseEvent) => {
                if (drawKind || dragPts) return;
                const rect = root.getBoundingClientRect();
                const p = canvasPointer(rect, e.clientX - rect.left, e.clientY - rect.top);
                const sel = shapes.find((s) => s.id === o.selectedId);
                if (sel && handleAt(sel, [p.x, p.y], 8 * p.scale) >= 0) { setCursor("nwse-resize"); claimCursor(e); return; }
                if (topHit([p.x, p.y], 8 * p.scale)) { setCursor("move"); claimCursor(e); } else if (!cursorClaimed(e)) setCursor("default");
              });

              root.addEventListener("mousedown", (e: MouseEvent) => {
                if (e.button !== 0 || drawKind) return;
                const rect = root.getBoundingClientRect();
                const down = { x: e.clientX - rect.left, y: e.clientY - rect.top };
                const dc = canvasPointer(rect, down.x, down.y);
                const dp: Pt = [dc.x, dc.y];
                const tol = 8 * dc.scale;
                const sel = shapes.find((s) => s.id === o.selectedId);
                const handle = sel ? handleAt(sel, dp, tol) : -1;
                const hit = handle >= 0 ? sel! : topHit(dp, tol);
                if (!hit) return; // not ours: the plain shapes' plugin and the plot take it
                e.preventDefault();
                e.stopImmediatePropagation();
                const ov = over.getBoundingClientRect();
                const grab = { root: rect, over: ov };
                const [cw, chh] = [u.ctx.canvas.width, u.ctx.canvas.height];
                if (handle < 0) {
                  o.onSelect?.(hit.id);
                  const dbl = lastPolyClick.id === hit.id && e.timeStamp - lastPolyClick.time < 400;
                  if (dbl) lastPolyClick = { id: null, time: 0 };
                  if (dbl && o.onOpen) return o.onOpen(hit.id, conv(hit));
                }
                const base = hit.pts!;
                const dataAt = (ev: MouseEvent): [number, number] => [pointerVal(u, ov, ev, "x"), pointerVal(u, ov, ev, "y")];
                const scale = rect.width > 0 ? cw / rect.width : 1;
                const move = (ev: MouseEvent) => {
                  let next: [number, number][];
                  if (handle >= 0) {
                    // one point follows the pointer, clamped to the canvas
                    if (hit.anchor === "page") {
                      const c = canvasPointer(rect, ev.clientX - rect.left, ev.clientY - rect.top);
                      next = base.map((p, i) => (i === handle ? [Math.min(1, Math.max(0, cw > 0 ? c.x / cw : 0)), Math.min(1, Math.max(0, chh > 0 ? c.y / chh : 0))] : p));
                    } else {
                      const c = clampToCanvas(u, ...dataAt(ev), 6, grab);
                      next = base.map((p, i) => (i === handle ? [c.x, c.y] : p));
                    }
                  } else {
                    // the whole object: ONE offset in pixels, limited as a whole (lib/shapeMove)
                    const c = canvasPointer(rect, ev.clientX - rect.left, ev.clientY - rect.top);
                    const delta = hit.anchor === "page"
                      ? { x: cw > 0 ? (c.x - dc.x) / cw : 0, y: chh > 0 ? (c.y - dc.y) / chh : 0 }
                      : { x: (pointerOff(u, ov, ev, "x") - pointerOff(u, ov, e, "x")) * scale, y: (pointerOff(u, ov, ev, "y") - pointerOff(u, ov, e, "y")) * scale };
                    next = moveShapePoints(u, base, hit.anchor, delta, grab);
                  }
                  dragPts = { id: hit.id, pts: next };
                  u.redraw();
                };
                const up = (ev: MouseEvent) => {
                  ownerDoc(u.over).removeEventListener("mousemove", move);
                  ownerDoc(u.over).removeEventListener("mouseup", up);
                  const moved = Math.hypot(ev.clientX - rect.left - down.x, ev.clientY - rect.top - down.y) >= CLICK_PX;
                  if (handle < 0) lastPolyClick = moved ? { id: null, time: 0 } : { id: hit.id, time: ev.timeStamp };
                  const d = dragPts;
                  dragPts = null;
                  if (d && moved) o.onReshape?.(d.id, { pts: d.pts, ...ends(d.pts) });
                  u.redraw();
                  redrawSoon(u);
                };
                ownerDoc(u.over).addEventListener("mousemove", move);
                ownerDoc(u.over).addEventListener("mouseup", up);
              }, { capture: true });

              root.addEventListener("contextmenu", (e: MouseEvent) => {
                const rect = root.getBoundingClientRect();
                const p = canvasPointer(rect, e.clientX - rect.left, e.clientY - rect.top);
                const hit = topHit([p.x, p.y], 8 * p.scale);
                if (!hit) return;
                e.preventDefault();
                e.stopImmediatePropagation();
                o.onSelect?.(hit.id);
                o.onContextMenu?.(hit.id, e.clientX, e.clientY, conv(hit));
              }, { capture: true });
            }
          : undefined,
      draw: (u: uPlot) => {
        const { ctx } = u;
        const k = plotRatio(u); // canvas px per CSS px: sized in CSS px
        for (const s of shapes) {
          const px = canvasPoints({ ...s, pts: ptsOf(s) }, viewMapper(u, s.anchor));
          if (!px) continue;
          drawPolyShape(ctx, s.kind as PolyKind, px, scaledShapeStyle(shapeDrawStyle(s, inkColor), k));
          if (opts?.interactive && opts.selectedId === s.id) {
            ctx.save();
            const sel = opts.selectColor ?? inkColor;
            ctx.strokeStyle = ctx.fillStyle = sel;
            ctx.lineWidth = k;
            ctx.setLineDash([3 * k, 2 * k]);
            const [xs, ys] = [px.map((p) => p[0]), px.map((p) => p[1])];
            ctx.strokeRect(Math.min(...xs) - 4 * k, Math.min(...ys) - 4 * k, Math.max(...xs) - Math.min(...xs) + 8 * k, Math.max(...ys) - Math.min(...ys) + 8 * k);
            ctx.setLineDash([]);
            if (s.kind !== "freehand") for (const p of px) ctx.fillRect(p[0] - 3 * k, p[1] - 3 * k, 6 * k, 6 * k);
            ctx.restore();
          }
        }
        // the drawing under way: a dashed ghost, the rubber band to the pointer included
        if (drawing) {
          const pts: [number, number][] = drawing.cursor && drawing.kind !== "freehand" ? [...drawing.pts, drawing.cursor] : drawing.pts;
          const px = canvasPoints({ pts, x1: 0, y1: 0, x2: 0, y2: 0 }, viewMapper(u, undefined));
          if (px && px.length > 1) {
            drawPolyShape(ctx, drawing.kind, px, scaledShapeStyle({
              stroke: inkColor, fill: inkColor, opacity: defaultShapeOpacity(drawing.kind), width: DEFAULT_SHAPE_WIDTH, dash: [4, 3],
            }, k));
          }
        }
      },
    },
  };
}
