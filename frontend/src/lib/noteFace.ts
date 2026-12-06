// An imported note (an Origin text box without a box of its own) that data or a tick mark crosses gets a paper-coloured halo round its glyphs (a box would cut a peak's tip): its text stays readable and the data is hidden only at
// the strokes. A note nobody crosses is drawn exactly as before. Drawing only: the
// note keeps its place. The export does the same (`calc/figure_note_face.py`, symbols and ticks by `calc/figure_ink_hits.py`).
import type uPlot from "uplot";
import type { Box } from "./noteKeepInFrame";

export const NOTE_HALO_PX = 4; // 3 pt: the stroke width the export gives the same note
const MAX_POINTS = 3000; // points tested per series: a longer one is sampled (a segment still counts)

/** The tick marks a plot's axes drew last, in canvas px, kept on the plot instance itself (it dies with the plot). */
type Ticked = { _qzTicks?: Record<string, Box[]> };
export const rememberTicks = (u: uPlot, key: string, rects: Box[]): void => {
  const t = u as unknown as Ticked;
  (t._qzTicks ??= {})[key] = rects;
};

const meets = (a: Box, b: Box): boolean => a.left < b.left + b.width && b.left < a.left + a.width && a.top < b.top + b.height && b.top < a.top + a.height;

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
  const pr = devicePixelRatio || 1, xs = u.data[0];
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

/** The tick marks and tick numbers the plot drew that meet `box` (canvas px): what a halo or a face over `box` leaves visible. */
export const ticksIn = (u: uPlot, box: Box): Box[] => {
  const g = NOTE_HALO_PX * (devicePixelRatio || 1); // the halo reaches this far past the glyphs
  const wide = { left: box.left - g, top: box.top - g, width: box.width + 2 * g, height: box.height + 2 * g };
  return Object.values((u as unknown as Ticked)._qzTicks ?? {}).flatMap((rs) => rs.filter((r) => meets(wide, r)));
};

/** Run `fn` with the drawing kept off `keep` (canvas px): a paper halo or face is painted round a tick, never over it. */
export function withoutBoxes(ctx: CanvasRenderingContext2D, keep: readonly Box[] | undefined, fn: () => void): void {
  if (!keep?.length) return fn();
  ctx.save();
  ctx.beginPath();
  ctx.rect(-1e6, -1e6, 2e6, 2e6);
  for (const r of keep) ctx.rect(r.left, r.top, r.width, r.height);
  ctx.clip("evenodd");
  fn();
  ctx.restore();
}

const NO_OP_RULES = new Set(["stroke", "fill", "beginPath", "moveTo", "lineTo", "closePath"]);
/** A context that draws every text run it is given as a paper outline of `width` px (a halo) and draws nothing else: run a rich note's own
 *  drawing over it, then over the real context, and the note has its halo as a plain note has. */
export function haloContext(ctx: CanvasRenderingContext2D, paper: string, width: number): CanvasRenderingContext2D {
  return new Proxy(ctx, {
    get(t, k) {
      if (k === "fillText") {
        return (text: string, x: number, y: number) => {
          t.save();
          t.strokeStyle = paper;
          t.lineWidth = width;
          t.lineJoin = "round";
          t.strokeText(text, x, y);
          t.restore();
        };
      }
      if (typeof k === "string" && NO_OP_RULES.has(k)) return () => {};
      const v = Reflect.get(t, k) as unknown;
      return typeof v === "function" ? (v as (...a: unknown[]) => unknown).bind(t) : v;
    },
    set(t, k, v) {
      Reflect.set(t, k, v);
      return true;
    },
  });
}
