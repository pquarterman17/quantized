// An imported note (an Origin text box without a box of its own) that data or a tick mark crosses gets a paper-coloured halo round its glyphs (a box would cut a peak's tip): its text stays readable and the data is hidden only at
// the strokes. A note nobody crosses is drawn exactly as before. Drawing only: the
// note keeps its place. The export does the same (`calc/figure_note_face.py`, symbols and ticks by `calc/figure_ink_hits.py`).
import type uPlot from "uplot";
import type { Box } from "./noteKeepInFrame";
import { plotRatio } from "./plotRatio";
import { isTurned, turnedFrame } from "./uplotTurnView";

export const NOTE_HALO_PX = 4; // 3 pt: the stroke width the export gives the same note
const MAX_POINTS = 3000; // points tested per series: a longer one is sampled (a segment still counts)

/** Canvas rectangles of turned plot `u` in the coordinates of its upright view (lib/uplotTurnView.ts): the overlays that
 *  read the ticks back (notes, reference line labels) lay themselves out through that view, not in canvas px. */
function inView(u: uPlot, rects: Box[]): Box[] {
  const [, , , , e, f] = turnedFrame(u).matrix;
  return rects.map((b) => ({ left: f - b.top - b.height, top: e - b.left - b.width, width: b.height, height: b.width }));
}

/** The tick marks a plot's axes drew last, in canvas px (view px on a turned plot), kept on the plot instance itself (it dies with the plot). */
type Ticked = { _qzTicks?: Record<string, Box[]> };
export const rememberTicks = (u: uPlot, key: string, rects: Box[]): void => {
  const t = u as unknown as Ticked;
  (t._qzTicks ??= {})[key] = isTurned(u) ? inView(u, rects) : rects;
  const used = labelReach.get(u);
  if (used && !sameReach(used, tickReach(u))) {
    // The reference line labels were placed before these ticks were drawn (the plugins run in turn): paint once more with them known.
    queueMicrotask(() => {
      const had = labelReach.get(u);
      if (had && !sameReach(had, tickReach(u))) { try { u.redraw(false, false); } catch { /* the plot is gone */ } }
    });
  }
};

/** How far the inward tick marks reach into the plot from each frame side, canvas px. */
export interface Reach { top: number; bottom: number; left: number; right: number }
/** The reach the reference line labels of a plot cleared when they were last drawn. */
export const labelReach = new WeakMap<object, Reach>();
const sameReach = (a: Reach, b: Reach): boolean => a.top === b.top && a.bottom === b.bottom && a.left === b.left && a.right === b.right;

/** The inward reach of the tick marks the plot's axes drew last, per frame side (a mark is the part of a tick that lies inside the plot). */
export function tickReach(u: uPlot): Reach {
  const { left, top, width, height } = u.bbox;
  const r: Reach = { top: 0, bottom: 0, left: 0, right: 0 };
  for (const b of ticksOf(u)) {
    const right = b.left + b.width, bottom = b.top + b.height;
    if (b.height >= b.width && b.left >= left - 1 && right <= left + width + 1) { // a vertical mark: a tick of a horizontal axis
      if (b.top <= top + 1 && bottom > top) r.top = Math.max(r.top, Math.min(bottom, top + height) - top);
      if (bottom >= top + height - 1 && b.top < top + height) r.bottom = Math.max(r.bottom, top + height - Math.max(b.top, top));
    } else if (b.width > b.height && b.top >= top - 1 && bottom <= top + height + 1) {
      if (b.left <= left + 1 && right > left) r.left = Math.max(r.left, Math.min(right, left + width) - left);
      if (right >= left + width - 1 && b.left < left + width) r.right = Math.max(r.right, left + width - Math.max(b.left, left));
    }
  }
  return r;
}

export const meets = (a: Box, b: Box): boolean => a.left < b.left + b.width && b.left < a.left + a.width && a.top < b.top + b.height && b.top < a.top + a.height;

/** Whether the segment p -> q passes through `b` (Liang-Barsky). */
function segmentMeets(b: Box, px: number, py: number, qx: number, qy: number): boolean {
  let lo = 0, hi = 1;
  for (const [d, o, size] of [[qx - px, px - b.left, b.width], [qy - py, py - b.top, b.height]] as const) {
    if (d === 0) { if (o < 0 || o > size) return false; continue; }
    const [s, t] = d > 0 ? [-o / d, (size - o) / d] : [(size - o) / d, -o / d];
    lo = Math.max(lo, s); hi = Math.min(hi, t);
    if (lo > hi) return false;
  }
  return true;
}

/** Whether a visible series (its line or its symbols) or a tick mark of the plot crosses `box` (canvas px). */
export function noteCrossed(u: uPlot, box: Box): boolean {
  const ticks = (u as unknown as Ticked)._qzTicks;
  if (ticks && Object.values(ticks).some((rs) => rs.some((r) => meets(box, r)))) return true;
  const pr = plotRatio(u), xs = u.data[0];
  for (let i = 1; i < u.series.length; i++) {
    const s = u.series[i], ys = u.data[i];
    if (!s || s.show === false || !ys || !xs) continue;
    const pad = (Math.max(s.width ?? 0, s.points?.show === false ? 0 : s.points?.size ?? 0) / 2) * pr;
    const b = { left: box.left - pad, top: box.top - pad, width: box.width + 2 * pad, height: box.height + 2 * pad };
    const step = Math.max(1, Math.ceil(xs.length / MAX_POINTS));
    let prev: [number, number] | null = null;
    for (let k = 0; k < xs.length; k += step) {
      const y = ys[k];
      if (y == null) { prev = null; continue; }
      const x = u.valToPos(xs[k] as number, "x", true), v = u.valToPos(y, s.scale ?? "y", true);
      if (!Number.isFinite(x) || !Number.isFinite(v)) { prev = null; continue; }
      if (x >= b.left && x <= b.left + b.width && v >= b.top && v <= b.top + b.height) return true;
      if (prev && s.width && segmentMeets(b, prev[0], prev[1], x, v)) return true;
      prev = [x, v];
    }
  }
  return false;
}

/** The halo colour of an imported note (its box `box`, canvas px): the paper colour when data or a tick crosses it, else undefined. */
export const noteHalo = (u: uPlot, box: Box, paper: string | undefined): string | undefined => (paper && box.width > 0 && noteCrossed(u, box) ? paper : undefined);

/** Every tick mark and tick number rectangle the plot drew (canvas px). */
export const ticksOf = (u: uPlot): Box[] => Object.values((u as unknown as Ticked)._qzTicks ?? {}).flat();
