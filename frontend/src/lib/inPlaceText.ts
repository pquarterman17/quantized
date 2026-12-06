// Pure helpers of the type-in-place text editor (store/inPlaceText.ts): where its box stands, and which objects it may edit.

import type { InPlaceBox } from "../store/inPlaceText";

/** The least width of an editing box, px: a one-letter title still leaves room to type. */
export const MIN_BOX_W = 120;
const PAD = 6;

/** The box's CSS position for the object drawn in `box`, kept inside the `vw` x `vh` viewport. A title on its side is centred on
 *  the title; the others start at its left edge. The width grows past the drawn text so typing never wraps early. */
export function editorFrame(box: InPlaceBox, align: "left" | "center", bounds: InPlaceBox, lines = 1): { left: number; top: number; width: number; height: number } {
  const [vl, vt, vw, vh] = [bounds.left, bounds.top, bounds.left + bounds.width, bounds.top + bounds.height];
  const width = Math.min(Math.max(box.width + 2 * PAD + 24, MIN_BOX_W), Math.max(MIN_BOX_W, vw - vl - 8));
  const height = Math.max(box.height + 2, 22) + (lines > 1 ? (lines - 1) * 16 : 0);
  const centre = box.left + box.width / 2;
  const rawLeft = align === "center" ? centre - width / 2 : box.left - PAD;
  const left = Math.min(Math.max(vl + 4, rawLeft), Math.max(vl + 4, vw - width - 4));
  const rawTop = box.top + box.height / 2 - height / 2;
  const top = Math.min(Math.max(vt + 4, rawTop), Math.max(vt + 4, vh - height - 4));
  return { left, top, width, height };
}

/** Where the "More…" button (`w` x `h`) stands beside the frame inside `bounds`: right of it, else left, else under it, else over it. */
export function moreFrame(frame: { left: number; top: number; width: number; height: number }, bounds: InPlaceBox, w = 64): { left: number; top: number } {
  const [r, b] = [bounds.left + bounds.width - 4, bounds.top + bounds.height - 4];
  if (frame.left + frame.width + 4 + w <= r) return { left: frame.left + frame.width + 4, top: frame.top };
  if (frame.left - 4 - w >= bounds.left + 4) return { left: frame.left - 4 - w, top: frame.top };
  const left = Math.min(Math.max(bounds.left + 4, frame.left), r - w);
  return frame.top + frame.height + 4 + frame.height <= b ? { left, top: frame.top + frame.height + 4 } : { left, top: Math.max(bounds.top + 4, frame.top - 4 - frame.height) };
}

/** One more than the number of line breaks in `text`: the rows a multi-line box opens with. */
export function lineCount(text: string): number {
  return text.split("\n").length;
}
