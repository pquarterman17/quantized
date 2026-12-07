// A note, label or drawn line of a panel that the screen does not show, "Export page" does not draw (screen wins). On the screen a panel is its own
// canvas: a text box or shape pinned at DATA coordinates that lies outside that canvas (after the panel's range changed, or because the
// import put it beyond its frame) is simply not there, while the page's one figure has room above and beside every frame and drew it in the
// margin or over a neighbour. The test is the screen's own: each mark is placed through the live cell's `valToPos`, the note's box through
// `annotationLayout`, and a mark whose box lies wholly outside the cell's canvas is left out of the request. A page-pinned mark is never
// left out (its place is a fraction of the canvas); a panel with no live cell (the stage is not showing it) is sent as it is.
// The cell's geometry (its canvas and plot area) is the live one, but the RANGES are the panel's own: the export draws the range the panel is
// set to, not the zoom the user has on screen at that moment. Lazy: the page export command is the only importer.

import type uPlot from "uplot";

import { annotationBox, annotationLayout } from "./annotationGeometry";
import type { SpatialPanel } from "./multipanel";
import type { Annotation, Shape } from "./types";
import { figureFont } from "./figureFont";

type Cell = Pick<uPlot, "valToPos" | "ctx" | "bbox" | "scales">;
const BASE_FONT = figureFont(12);

/** The cell's canvas in its own device pixels. */
const size = (u: Cell): { w: number; h: number } => ({ w: u.ctx.canvas?.width ?? u.bbox.left + u.bbox.width, h: u.ctx.canvas?.height ?? u.bbox.top + u.bbox.height });
const touches = (box: { left: number; top: number; width: number; height: number }, w: number, h: number): boolean =>
  box.left + box.width >= 0 && box.left <= w && box.top + box.height >= 0 && box.top <= h;

/** Whether the screen draws the note: its label box meets the cell's canvas. A note with no place (a log axis it is off) is not drawn either. */
export function noteShown(u: Cell, a: Annotation): boolean {
  if (a.anchor === "page") return true;
  const font = u.ctx.font;
  try {
    const layout = annotationLayout(u, a, BASE_FONT);
    if (!layout) return false;
    const { w, h } = size(u);
    const box = annotationBox(layout);
    // the dot itself counts: a note whose label is empty is its dot
    return touches({ left: Math.min(box.left, layout.px), top: Math.min(box.top, layout.py), width: Math.max(box.width, 1), height: Math.max(box.height, 1) }, w, h);
  } finally {
    u.ctx.font = font; // the layout measured with the note's font on the live canvas
  }
}

/** Whether the screen draws any of the shape: the box of its defining points meets the canvas. */
export function shapeShown(u: Cell, s: Shape): boolean {
  if (s.anchor === "page") return true;
  const pts: [number, number][] = s.pts ?? [[s.x1, s.y1], [s.x2, s.y2], ...(s.x3 !== undefined && s.y3 !== undefined ? ([[s.x3, s.y3]] as [number, number][]) : [])];
  const px = pts.filter(([x, y]) => Number.isFinite(x) && Number.isFinite(y)).map(([x, y]) => [u.valToPos(x, "x", true), u.valToPos(y, "y", true)] as const);
  if (!px.length || px.some(([x, y]) => !Number.isFinite(x) || !Number.isFinite(y))) return true; // not placeable here (log axis): the export decides, as before
  const xs = px.map((p) => p[0]);
  const ys = px.map((p) => p[1]);
  const { w, h } = size(u);
  return touches({ left: Math.min(...xs), top: Math.min(...ys), width: Math.max(...xs) - Math.min(...xs), height: Math.max(...ys) - Math.min(...ys) }, w, h);
}

/** The cell's canvas and plot area with the panel's own ranges (and linear or log scale) in place of the live zoom. */
export function cellAtRange(u: Cell, p: Pick<SpatialPanel, "xLim" | "yLim" | "xLog" | "yLog">): Cell {
  const to = (v: number, [lo, hi]: [number, number], log: boolean) => (log ? (Math.log10(v) - Math.log10(lo)) / (Math.log10(hi) - Math.log10(lo)) : (v - lo) / (hi - lo));
  return {
    ctx: u.ctx,
    bbox: u.bbox,
    scales: { x: { min: p.xLim[0], max: p.xLim[1], distr: p.xLog ? 3 : 1 }, y: { min: p.yLim[0], max: p.yLim[1], distr: p.yLog ? 3 : 1 } } as unknown as uPlot["scales"],
    valToPos: ((v: number, key: string) => (key === "x" ? u.bbox.left + to(v, p.xLim, p.xLog) * u.bbox.width : u.bbox.top + (1 - to(v, p.yLim, p.yLog)) * u.bbox.height)) as uPlot["valToPos"],
  };
}

/** `panels` without the data-pinned notes and shapes their live cell does not draw. The same array when nothing is left out. */
export function withoutOffCanvasMarks(panels: readonly SpatialPanel[], cellOf: (index: number) => Cell | undefined): readonly SpatialPanel[] {
  let changed = false;
  const out = panels.map((p, i) => {
    const live = cellOf(i);
    if (!live || (!p.annotations?.length && !p.shapes?.length)) return p;
    const u = cellAtRange(live, p);
    const annotations = p.annotations?.filter((a) => noteShown(u, a));
    const shapes = p.shapes?.filter((s) => shapeShown(u, s));
    if (annotations?.length === p.annotations?.length && shapes?.length === p.shapes?.length) return p;
    changed = true;
    return { ...p, ...(annotations ? { annotations } : {}), ...(shapes ? { shapes } : {}) };
  });
  return changed ? out : panels;
}
