// Pure helpers of the type-in-place text editor (store/inPlaceText.ts): where its box stands, and which objects it may edit.

import type { InPlaceBox } from "../store/inPlaceText";

/** The least width of an editing box, px: a one-letter title still leaves room to type. */
export const MIN_BOX_W = 120;
const PAD = 6;

/** The box's CSS position for the object drawn in `box`, kept inside the `vw` x `vh` viewport. A title on its side is centred on
 *  the title; the others start at its left edge. The width grows past the drawn text so typing never wraps early. */
export function editorFrame(box: InPlaceBox, align: "left" | "center", vw: number, vh: number, lines = 1): { left: number; top: number; width: number; height: number } {
  const width = Math.min(Math.max(box.width + 2 * PAD + 24, MIN_BOX_W), Math.max(MIN_BOX_W, vw - 8));
  const height = Math.max(box.height + 2, 22) + (lines > 1 ? (lines - 1) * 16 : 0);
  const centre = box.left + box.width / 2;
  const rawLeft = align === "center" ? centre - width / 2 : box.left - PAD;
  const left = Math.min(Math.max(4, rawLeft), Math.max(4, vw - width - 4));
  const rawTop = box.top + box.height / 2 - height / 2;
  const top = Math.min(Math.max(4, rawTop), Math.max(4, vh - height - 4));
  return { left, top, width, height };
}

/** One more than the number of line breaks in `text`: the rows a multi-line box opens with. */
export function lineCount(text: string): number {
  return text.split("\n").length;
}
