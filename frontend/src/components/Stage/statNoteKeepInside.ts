// Where a statistics plot's text box stands when the room below the plot is not enough for it.
import type { Annotation } from "../../lib/types";
import type { NoteFrame } from "./statNoteFrame";

/** A text box under the axis (a typed axis title, a caption) stays on the canvas: the room below the plot is the painter's, a note Origin placed
 *  lower than that is drawn as low as the canvas goes, never cut off at its edge (the figure has the room). `y` is the box's centre ("cc"), its
 *  bottom ("bc") or its top (the corners, "tc"): the lowest each may stand is what still leaves its own lines on the canvas. */
export function keepInside(n: Annotation, frame: NoteFrame, canvasH: number, px: number): Annotation {
  const lines = Math.max(1, n.text.split("\n").length);
  const lowest = canvasH - 2 - (n.corner === "cc" ? px * 0.75 * lines : n.corner === "bc" ? 0 : px * 1.25 * lines);
  return frame.yPx(n.y) > lowest ? { ...n, y: frame.yVal(lowest) } : n;
}
