// What an imported Origin note says about its box beyond its text and place (F-1001 to F-1005): the turn, the frame and the fill.
// Pure, and only reached from `originFigureAnnotations` (the lazy apply).
import type { Annotation, OriginFigure } from "./types";

type Mark = NonNullable<OriginFigure["annotation_marks"]>[number];

/** The annotation keys a mark's `rot`, `frame` and `frame_pt` ask for: `frame` (a fill alone draws no line, a line alone no fill) and
 *  the `look` keys `rot` (degrees, counter-clockwise, about the note's anchor) and `bw` (the frame's line width in points). */
export function originNoteExtras(m: Mark): { frame?: Annotation["frame"]; look: NonNullable<Annotation["look"]> } {
  const look: NonNullable<Annotation["look"]> = m.rot ? { rot: m.rot } : {};
  const f = m.frame;
  if (!f) return { look };
  if (f.stroke) look.bw = m.frame_pt ?? 0.5;
  else look.bw = 0;
  return { look, frame: { ...(f.stroke ? { stroke: f.stroke } : {}), fill: f.fill ?? "none", ...(f.opacity !== undefined ? { opacity: f.opacity } : {}) } };
}
