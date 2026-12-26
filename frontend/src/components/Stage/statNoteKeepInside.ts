// Where a statistics plot's text box stands when the room below the plot is not enough for it.
import type { Annotation } from "../../lib/types";
import type { NoteFrame } from "./statNoteFrame";

/** A corner whose point is the TOP of its text (`true` = the top left, an imported box's own). */
export const isTop = (c: Annotation["corner"]): boolean => c === true || (typeof c === "string" && c.startsWith("t"));

/** A text box under the axis (a typed axis title, a caption) stays on the canvas: the room below the plot is the painter's, a note Origin placed
 *  lower than that is drawn as low as the canvas goes, never cut off at its edge (the figure has the room). `y` is the box's centre ("cc"), its
 *  bottom ("bc") or its top (the corners, "tc"): the lowest each may stand is what still leaves its own lines on the canvas. */
export function keepInside(n: Annotation, frame: NoteFrame, canvasH: number, px: number): Annotation {
  const lines = Math.max(1, n.text.split("\n").length);
  // A caption typed ABOVE the frame (its top over it) ends above the frame's line: the plot here can be so short that the page's own
  // gap is less than a line of text, and the text would be struck through by the frame.
  const top = frame.yPx(n.y);
  const edge = frame.rect?.y ?? -Infinity;
  const over = edge - px * 1.25 * lines - 1;
  if (isTop(n.corner) && top < edge && top > over) return { ...n, y: frame.yVal(over) };
  const lowest = canvasH - 2 - (n.corner === "cc" ? px * 0.75 * lines : n.corner === "bc" ? 0 : px * 1.25 * lines);
  return frame.yPx(n.y) > lowest ? { ...n, y: frame.yVal(lowest) } : n;
}
