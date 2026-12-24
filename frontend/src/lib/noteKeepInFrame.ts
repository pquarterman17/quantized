// An imported note (or legend) box that starts INSIDE its plot frame but runs over the frame's edge is drawn moved back inside by
// the overlap: a small panel of an Origin page has a frame a few lines high, and a note hanging down from a point near the bottom
// crossed the frame line (Graph24 "30 nm As deposited"). Drawing only: the saved place is not changed. A box whose own corner is
// off the frame (a title Origin put below it) stays where Origin put it. The export does the same (`calc/figure_note_frame.py`);
// the cases are pinned by `tests/fixtures/wire/note_in_frame.json`, which a vitest and a pytest both read.

/** The smallest text px a note is shrunk to, so that it fits a frame that is smaller than the text. */
export const NOTE_FLOOR_PX = 6;
/** A moved box stands this far (px) inside the frame line, not on it. */
export const NOTE_PAD_PX = 3;

export interface Box { left: number; top: number; width: number; height: number }

/** How far the span `lo .. lo + size` moves to stand in `from .. to`; its start wins when it is longer than the room. */
export function shiftInto(lo: number, size: number, from: number, to: number): number {
  const move = Math.min(0, to - (lo + size));
  return lo + move < from ? Math.max(move, from - lo) : move;
}

const EDGE_SLACK_EM = 0.5;

export interface KeepIn { dx: number; dy: number; /** share of its size the text must shrink to (1 = none) */ k: number }

/** Whether `box`'s corner stands in `edge`; a corner this close outside the line is still the frame's (`calc.figure_note_frame`). */
export function startsIn(box: Box, edge: Box, px: number): boolean {
  const slack = 0.5 + EDGE_SLACK_EM * px;
  return box.left >= edge.left - slack && box.left <= edge.left + edge.width + slack && box.top >= edge.top - slack && box.top <= edge.top + edge.height + slack;
}

/** The move (and shrink) that puts `box` inside `frame`, or null when its corner is off the frame or nothing crosses. `px` is the
 *  box's own text size, so a shrink never goes below `NOTE_FLOOR_PX`. */
export function keepInFrame(box: Box, edge: Box, px: number): KeepIn | null {
  const eps = 0.5;
  const frame = { left: edge.left + NOTE_PAD_PX, top: edge.top + NOTE_PAD_PX, width: edge.width - 2 * NOTE_PAD_PX, height: edge.height - 2 * NOTE_PAD_PX };
  if (!startsIn(box, edge, px) || !(box.width > 0) || !(box.height > 0)) return null;
  const k = Math.max(NOTE_FLOOR_PX / px, Math.min(1, frame.width / box.width, frame.height / box.height));
  const w = box.width * Math.min(1, k), h = box.height * Math.min(1, k);
  const dx = shiftInto(box.left, w, frame.left, frame.left + frame.width);
  const dy = shiftInto(box.top, h, frame.top, frame.top + frame.height);
  return dx || dy || k < 1 ? { dx, dy, k: Math.min(1, k) } : null;
}

export const hits = (a: Box, b: Box): boolean => a.left < b.left + b.width && b.left < a.left + a.width && a.top < b.top + b.height && b.top < a.top + a.height;
const inside = (a: Box, f: Box): boolean => a.left >= f.left - 0.01 && a.top >= f.top - 0.01 && a.left + a.width <= f.left + f.width + 0.01 && a.top + a.height <= f.top + f.height + 0.01;

/** Where `box` (a note already moved into `edge`) stands when it must also keep clear of `obstacles` (a legend, other notes): itself when it
 *  meets none; else the nearest place beside the obstacle it meets (left, right, above or below) that is inside the frame and clear of all
 *  of them, or, when there is none, beside any obstacle (a note that already moved to the legend's side); else null, and the caller leaves the note where Origin put it. A move never creates a new overlap. */
export function settleBox(box: Box, edge: Box, obstacles: readonly Box[]): { left: number; top: number } | null {
  const hit = obstacles.filter((o) => hits(box, o));
  if (!hit.length) return { left: box.left, top: box.top };
  const frame = { left: edge.left + NOTE_PAD_PX, top: edge.top + NOTE_PAD_PX, width: edge.width - 2 * NOTE_PAD_PX, height: edge.height - 2 * NOTE_PAD_PX };
  const free = (of: readonly Box[]): { left: number; top: number }[] => of.flatMap((o) => [
    { left: o.left - box.width - NOTE_PAD_PX, top: box.top }, { left: o.left + o.width + NOTE_PAD_PX, top: box.top },
    { left: box.left, top: o.top - box.height - NOTE_PAD_PX }, { left: box.left, top: o.top + o.height + NOTE_PAD_PX },
  ]).filter((t) => { const b = { ...box, ...t }; return inside(b, frame) && !obstacles.some((o) => hits(b, o)); });
  let ok = free(hit);
  if (!ok.length) ok = free(obstacles);
  ok.sort((p, q) => Math.hypot(p.left - box.left, p.top - box.top) - Math.hypot(q.left - box.left, q.top - box.top));
  return ok[0] ?? null;
}
