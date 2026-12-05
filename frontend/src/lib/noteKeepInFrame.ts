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

export interface KeepIn { dx: number; dy: number; /** share of its size the text must shrink to (1 = none) */ k: number }

/** The move (and shrink) that puts `box` inside `frame`, or null when its corner is off the frame or nothing crosses. `px` is the
 *  box's own text size, so a shrink never goes below `NOTE_FLOOR_PX`. */
export function keepInFrame(box: Box, edge: Box, px: number): KeepIn | null {
  const eps = 0.5;
  const frame = { left: edge.left + NOTE_PAD_PX, top: edge.top + NOTE_PAD_PX, width: edge.width - 2 * NOTE_PAD_PX, height: edge.height - 2 * NOTE_PAD_PX };
  const starts = box.left >= edge.left - eps && box.left <= edge.left + edge.width + eps
    && box.top >= edge.top - eps && box.top <= edge.top + edge.height + eps;
  if (!starts || !(box.width > 0) || !(box.height > 0)) return null;
  const k = Math.max(NOTE_FLOOR_PX / px, Math.min(1, frame.width / box.width, frame.height / box.height));
  const w = box.width * Math.min(1, k), h = box.height * Math.min(1, k);
  const dx = shiftInto(box.left, w, frame.left, frame.left + frame.width);
  const dy = shiftInto(box.top, h, frame.top, frame.top + frame.height);
  return dx || dy || k < 1 ? { dx, dy, k: Math.min(1, k) } : null;
}
