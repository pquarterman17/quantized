// The notes and shapes of the X-Y plot, run over a statistics canvas. `annotationPlugin` and the shapes' plugins (select, move, resize, double-click
// to the popup, right-click menu, selection outline) only ever see a uPlot-shaped object; this builds one over the plot rectangle and the
// data map of `statNoteFrame`, so the Stat stage gets the same objects with the same gestures instead of a second editor.
//
//  - `root` is the canvas host itself, so an empty click still reaches the stage (slot picks, axis popups); the plugins' listeners are
//    taken off it again on every rebuild (`NoteHost.dispose`).
//  - The overlay canvas is drawn in device pixels like uPlot's, and the facade says so (`bbox`, `valToPos` with `canvas`).
import type uPlot from "uplot";

import type { Annotation, Shape } from "../../lib/types";
import { figureFont } from "../../lib/niceTicks";
import type { NoteFrame } from "./statNoteFrame";

export interface NoteHostArgs {
  host: HTMLElement;
  canvas: HTMLCanvasElement;
  frame: NoteFrame;
  w: number;
  h: number;
  dpr: number;
  ink: string;
  paper: string;
  accent: string;
  annotations: Annotation[];
  shapes: Shape[];
  /** The edit callbacks of `useAnnotationEdit` / `useShapeEdit` (null: not editable now). */
  annotationEdit: Parameters<typeof import("../../lib/uplotAnnotations").annotationPlugin>[3] | null;
  shapeEdit: Parameters<typeof import("../../lib/uplotShapes").shapesPlugin>[2] | null;
  selectedAnnotation: string | null;
  selectedShape: string | null;
  /** An armed Insert tool and what a finished gesture commits (`useShapeDraw.commitDrawn`, through the slot pin): the plot takes the gesture
   *  even with nothing on it yet. */
  draw?: { kind: NonNullable<Parameters<typeof import("../../lib/uplotShapes").shapesPlugin>[2]>["drawKind"]; commit: NonNullable<Parameters<typeof import("../../lib/uplotShapes").shapesPlugin>[2]>["onDrawCommit"] };
  /** Aborted when a newer mount has replaced this one before the plugin chunks arrived: nothing is then drawn or wired. */
  signal: AbortSignal;
}

export interface NoteHost {
  dispose: () => void;
}

type Listener = [string, EventListenerOrEventListenerObject, boolean | AddEventListenerOptions | undefined];

/** The host as the plugins' `root`: its listeners are remembered so that `dispose` takes them off. */
function trackedRoot(host: HTMLElement, own: Listener[]): HTMLElement {
  return new Proxy(host, {
    get(target, prop) {
      if (prop === "addEventListener") {
        return (type: string, fn: EventListenerOrEventListenerObject, opts?: boolean | AddEventListenerOptions) => {
          own.push([type, fn, opts]);
          target.addEventListener(type, fn, opts);
        };
      }
      const v = Reflect.get(target, prop, target) as unknown;
      return typeof v === "function" ? (v as (...a: unknown[]) => unknown).bind(target) : v;
    },
    set(target, prop, value) {
      return Reflect.set(target, prop, value, target);
    },
  });
}

/** The plot area as the plugins' `over`: a rectangle in client pixels at the plot rectangle of the host. */
function overOf(host: HTMLElement, frame: NoteFrame): HTMLElement {
  const style = { cursor: "" } as CSSStyleDeclaration;
  return {
    style,
    getBoundingClientRect: () => {
      const b = host.getBoundingClientRect();
      const r = frame.rect;
      return new DOMRect(b.left + r.x, b.top + r.y, r.w, r.h);
    },
  } as unknown as HTMLElement;
}

/** Draw the notes and shapes over the stat canvas and wire their gestures. Resolves null when nothing is drawn. The two plugin chunks are
 *  imported here (the X-Y plot loads them at startup), not linked, so that no chunk that hosts a statistics canvas depends on them. */
export async function mountNoteHost(a: NoteHostArgs): Promise<NoteHost | null> {
  if (!a.annotations.length && !a.shapes.length && !a.draw?.kind) return null;
  const [{ annotationPlugin }, { shapePlugins }] = await Promise.all([import("../../lib/uplotAnnotations"), import("../../lib/uplotShapePlugins")]);
  if (a.signal.aborted) return null;
  const { canvas, frame, dpr } = a;
  canvas.width = Math.round(a.w * dpr);
  canvas.height = Math.round(a.h * dpr);
  const ctx = canvas.getContext("2d");
  if (!ctx) return null;
  const own: Listener[] = [];
  const root = trackedRoot(a.host, own);
  const over = overOf(a.host, frame);
  const r = frame.rect;
  const pos = (v: number, key: string, canvasPx?: boolean): number => {
    const css = key === "x" ? frame.xPx(v) - r.x : frame.yPx(v) - r.y;
    return canvasPx ? (css + (key === "x" ? r.x : r.y)) * dpr : css;
  };
  const val = (p: number, key: string, canvasPx?: boolean): number => {
    const css = canvasPx ? p / dpr - (key === "x" ? r.x : r.y) : p;
    return key === "x" ? frame.xVal(css + r.x) : frame.yVal(css + r.y);
  };
  let redraw = () => {};
  const u = {
    root, over, ctx,
    bbox: { left: r.x * dpr, top: r.y * dpr, width: r.w * dpr, height: r.h * dpr },
    scales: { x: { ori: 0, distr: frame.xLog ? 3 : 1 }, y: { ori: 1, distr: frame.yLog ? 3 : 1 } },
    data: [[]], series: [] as unknown[], setData: () => {}, // no series: an imported note crossed by no data (`noteFace`) gets no halo here
    valToPos: pos, posToVal: val,
    redraw: () => redraw(),
  } as unknown as uPlot;
  const font = figureFont(frame.tick * dpr);
  const plugins = [
    // the plain shapes' plugin and the many-point kinds' (a curved arrow, F-1006): `shapePlugins` builds both as the X-Y plot does
    ...(a.shapes.length || a.shapeEdit || a.draw?.kind
      ? shapePlugins(
          { shapes: a.shapes, edit: a.shapeEdit && { ...a.shapeEdit, selectedId: a.selectedShape }, draw: a.draw?.kind ? { drawKind: a.draw.kind, onDrawCommit: a.draw.commit } : null },
          { ink: a.ink, accent: a.accent, pointer: true, font },
        )
      : []),
    a.annotations.length
      ? annotationPlugin(a.annotations, a.ink, font, { interactive: !!a.annotationEdit, selectColor: a.accent, paperColor: a.paper, selectedId: a.selectedAnnotation, ...a.annotationEdit })
      : null,
  ].filter((p): p is uPlot.Plugin => !!p);
  let alive = true;
  redraw = () => {
    if (!alive) return;
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    // the plot area clips what a data-anchored object draws, as uPlot's does; labels in the margins are drawn by the plugins unclipped
    for (const p of plugins) (p.hooks.draw as ((u: uPlot) => void) | undefined)?.(u);
  };
  for (const p of plugins) (p.hooks.ready as ((u: uPlot) => void) | undefined)?.(u);
  redraw();
  return {
    dispose: () => {
      alive = false;
      for (const [t, fn, o] of own) a.host.removeEventListener(t, fn, o);
      if (a.draw?.kind) a.host.style.cursor = ""; // the crosshair of an armed tool
      for (const p of plugins) (p.hooks.destroy as ((u: uPlot) => void) | undefined)?.(u);
      ctx.clearRect(0, 0, canvas.width, canvas.height);
    },
  };
}
