// Moving a whole drawn object by the pointer (plan item 56): ONE offset in pixels for every point, so the object keeps its size and
// form on a log, reciprocal or probability axis (a data-unit shift would stretch it there, and near the low end could land on or below
// zero), and ONE limit for the object's box, so an object pushed against the edge of the canvas keeps its form (clamping each point
// on its own flattened it). Pure but for the two scale methods it reads from the plot; both shape plugins (`uplotShapes.ts`,
// `uplotPolyShapes.ts`) call `moveShapePoints`. The arithmetic per axis is `limitDelta` + `moveAxis`.
import type uPlot from "uplot";

/** The offset allowed along one axis so that the box of `pos` stays `pad` px inside `[0, extent]`. An object larger than the canvas
 *  may move freely as long as some of it stays inside; one already past an edge is not pulled in by the first pixel. */
export function limitDelta(pos: readonly number[], delta: number, extent: number, pad: number): number {
  let lo = Infinity;
  let hi = -Infinity;
  for (const p of pos) {
    if (p < lo) lo = p;
    if (p > hi) hi = p;
  }
  let [min, max] = hi - lo > extent - 2 * pad ? [pad - hi, extent - pad - lo] : [pad - lo, extent - pad - hi];
  min = Math.min(min, 0);
  max = Math.max(max, 0);
  return Math.min(max, Math.max(min, delta));
}

/** `vals` moved by `delta` px along one axis: through `toPos`, one limited offset, back through `toVal`. An offset of zero, or a value
 *  with no position, leaves the stored numbers exactly as they were (no round trip through pixels). */
export function moveAxis(vals: readonly number[], delta: number, toPos: (v: number) => number, toVal: (p: number) => number, extent: number, pad: number): number[] {
  const pos = vals.map(toPos);
  if (!pos.every(Number.isFinite)) return [...vals];
  const d = limitDelta(pos, delta, extent, pad);
  return d === 0 ? [...vals] : pos.map((p) => toVal(p + d));
}

type Plot = Pick<uPlot, "valToPos" | "posToVal" | "ctx" | "root" | "over"> & Partial<Pick<uPlot, "scales">>;

/** `pts` (a shape's points, its own coordinates) moved by `delta`: for a data-anchored shape the pointer's offset in canvas px ALONG
 *  each scale's own axis (a turned plot runs X up the side); for a page-pinned one the offset in canvas fractions. `rects` are the
 *  plot and plot-area rectangles read at the press (selecting rebuilds the plot, and a detached element reads as zero). */
export function moveShapePoints(
  u: Plot,
  pts: readonly (readonly [number, number])[],
  anchor: "data" | "page" | undefined,
  delta: { x: number; y: number },
  rects: { root: { left: number; top: number; width: number }; over: { left: number; top: number } },
  pad = 6,
): [number, number][] {
  const [cw, chh] = [u.ctx.canvas?.width ?? 0, u.ctx.canvas?.height ?? 0];
  if (cw <= 0 || chh <= 0) return pts.map((p) => [p[0], p[1]]);
  const [xs, ys] = [pts.map((p) => p[0]), pts.map((p) => p[1])];
  let nx: number[];
  let ny: number[];
  if (anchor === "page") {
    const id = (v: number) => v;
    nx = moveAxis(xs, delta.x, id, id, 1, pad / cw);
    ny = moveAxis(ys, delta.y, id, id, 1, pad / chh);
  } else {
    const s = rects.root.width > 0 ? cw / rects.root.width : 1;
    const axis = (key: "x" | "y") => {
      const up = (u.scales?.[key]?.ori ?? (key === "x" ? 0 : 1)) === 1; // runs up the side of the canvas
      const off = up ? rects.over.top - rects.root.top : rects.over.left - rects.root.left;
      return { extent: up ? chh : cw, toPos: (v: number) => u.valToPos(v, key, true), toVal: (p: number) => u.posToVal(p / s - off, key) };
    };
    const [ax, ay] = [axis("x"), axis("y")];
    nx = moveAxis(xs, delta.x, ax.toPos, ax.toVal, ax.extent, pad);
    ny = moveAxis(ys, delta.y, ay.toPos, ay.toVal, ay.extent, pad);
  }
  return pts.map((_, i) => [nx[i]!, ny[i]!]);
}
