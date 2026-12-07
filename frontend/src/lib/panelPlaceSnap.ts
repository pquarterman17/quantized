// Snapping for "Arrange panels", pure (lib/panelPlace.ts holds the model). A frame being moved or resized snaps to the edges and
// centres of the other frames and of the page, and to the gaps the other frames already leave between themselves (so a third frame
// stands as far from its neighbour as the two before it are from each other). Everything is in page fractions; `tol` is the snap
// distance per axis in the same fractions (a few screen pixels).

import { MIN_PLACE, type PlaceRect } from "./panelPlace";

export interface Box { l: number; t: number; w: number; h: number }
export type Edge = "l" | "r" | "t" | "b";
export interface Snapped { rect: PlaceRect; guides: { x: number[]; y: number[] } }

const toBox = (p: PlaceRect): Box => ({ l: p[0], t: p[1], w: p[2], h: p[3] });
const fromBox = (b: Box): PlaceRect => [b.l, b.t, b.w, b.h];

type Axis = "x" | "y";
const lo = (b: Box, a: Axis) => (a === "x" ? b.l : b.t);
const len = (b: Box, a: Axis) => (a === "x" ? b.w : b.h);
const hi = (b: Box, a: Axis) => lo(b, a) + len(b, a);
const overlaps = (a: Box, b: Box, axis: Axis): boolean => {
  const o: Axis = axis === "x" ? "y" : "x"; // the other axis: boxes in one row (for x) or one column (for y)
  return lo(a, o) < hi(b, o) && lo(b, o) < hi(a, o);
};

/** The gaps the other boxes already leave between neighbours along `axis`. */
function gapsOf(others: readonly Box[], axis: Axis): number[] {
  const out: number[] = [];
  for (const a of others) for (const b of others) if (a !== b && overlaps(a, b, axis) && hi(a, axis) < lo(b, axis)) out.push(lo(b, axis) - hi(a, axis));
  return out;
}

/** The best correction of the positions `mine` (an edge or centre of the moving box) within `tol`, or null. `gap` marks the positions
 *  that are a low edge (a gap to the box before it) or a high edge (a gap to the box after it). */
function pull(
  mine: { v: number; kind: "lo" | "mid" | "hi" }[], targets: readonly number[], others: readonly Box[], gaps: readonly number[], axis: Axis, box: Box, tol: number,
): { delta: number; at: number } | null {
  let best: { delta: number; at: number } | null = null;
  const take = (delta: number, at: number) => {
    if (Math.abs(delta) <= tol && (!best || Math.abs(delta) < Math.abs(best.delta))) best = { delta, at };
  };
  for (const m of mine) for (const t of targets) take(t - m.v, t);
  for (const o of others) {
    if (!overlaps(box, o, axis)) continue;
    for (const g of gaps) {
      for (const m of mine) {
        if (m.kind === "lo") take(hi(o, axis) + g - m.v, hi(o, axis) + g);
        if (m.kind === "hi") take(lo(o, axis) - g - m.v, lo(o, axis) - g);
      }
    }
  }
  return best;
}

function targetsOf(others: readonly Box[], axis: Axis): number[] {
  return [0, 0.5, 1, ...others.flatMap((o) => [lo(o, axis), lo(o, axis) + len(o, axis) / 2, hi(o, axis)])];
}

/** `moving` carried by `dx`, `dy` (page fractions), snapped; `snap` false = exactly where the pointer put it. */
export function snapMove(start: PlaceRect, dx: number, dy: number, others: readonly PlaceRect[], tol: { x: number; y: number }, snap: boolean): Snapped {
  const b0 = toBox(start);
  const b: Box = { ...b0, l: b0.l + dx, t: b0.t + dy };
  const guides = { x: [] as number[], y: [] as number[] };
  if (snap) {
    const os = others.map(toBox);
    for (const axis of ["x", "y"] as Axis[]) {
      const mine = [{ v: lo(b, axis), kind: "lo" as const }, { v: lo(b, axis) + len(b, axis) / 2, kind: "mid" as const }, { v: hi(b, axis), kind: "hi" as const }];
      const hit = pull(mine, targetsOf(os, axis), os, gapsOf(os, axis), axis, b, tol[axis]);
      if (!hit) continue;
      if (axis === "x") b.l += hit.delta;
      else b.t += hit.delta;
      guides[axis].push(hit.at);
    }
  }
  return { rect: fromBox(b), guides };
}

/** The edges `edges` of `start` carried by `dx`, `dy`, snapped (each moving edge alone); the box never gets smaller than `MIN_PLACE`. */
export function snapResize(start: PlaceRect, edges: readonly Edge[], dx: number, dy: number, others: readonly PlaceRect[], tol: { x: number; y: number }, snap: boolean): Snapped {
  const b0 = toBox(start);
  let { l, t } = b0;
  let r = b0.l + b0.w;
  let btm = b0.t + b0.h;
  if (edges.includes("l")) l += dx;
  if (edges.includes("r")) r += dx;
  if (edges.includes("t")) t += dy;
  if (edges.includes("b")) btm += dy;
  const guides = { x: [] as number[], y: [] as number[] };
  if (snap) {
    const os = others.map(toBox);
    const cur = (): Box => ({ l, t, w: r - l, h: btm - t });
    const one = (axis: Axis, which: "lo" | "hi") => {
      const v = which === "lo" ? (axis === "x" ? l : t) : axis === "x" ? r : btm;
      const hit = pull([{ v, kind: which }], targetsOf(os, axis), os, gapsOf(os, axis), axis, cur(), tol[axis]);
      if (!hit) return;
      if (axis === "x") {
        if (which === "lo") l += hit.delta;
        else r += hit.delta;
      } else if (which === "lo") t += hit.delta;
      else btm += hit.delta;
      guides[axis].push(hit.at);
    };
    if (edges.includes("l")) one("x", "lo");
    if (edges.includes("r")) one("x", "hi");
    if (edges.includes("t")) one("y", "lo");
    if (edges.includes("b")) one("y", "hi");
  }
  // never inside out or below the least size: the dragged edge stops against the fixed one
  if (r - l < MIN_PLACE) {
    if (edges.includes("l")) l = r - MIN_PLACE;
    else r = l + MIN_PLACE;
  }
  if (btm - t < MIN_PLACE) {
    if (edges.includes("t")) t = btm - MIN_PLACE;
    else btm = t + MIN_PLACE;
  }
  return { rect: [l, t, r - l, btm - t], guides };
}

/** An arrow key: the rect moved by `step` page fractions (of the page's longer side) in the key's direction. */
export function nudge(start: PlaceRect, key: string, step: number, aspect: number): PlaceRect | null {
  // the same distance on both axes: `step` of the longer side (aspect = page width / height)
  const sx = aspect >= 1 ? step : step / aspect;
  const sy = aspect >= 1 ? step * aspect : step;
  const [l, t, w, h] = start;
  if (key === "ArrowLeft") return [l - sx, t, w, h];
  if (key === "ArrowRight") return [l + sx, t, w, h];
  if (key === "ArrowUp") return [l, t - sy, w, h];
  if (key === "ArrowDown") return [l, t + sy, w, h];
  return null;
}
