// A note whose text stands off its dot (`Annotation.look.dx`, `dy`, in em; see the field's doc): the layout moves the text's pivot
// to dot + offset. Small and eager: every layout asks. The leader line that joins dot and text is lib/noteLeader.ts (lazy).
import type { AnnotationLayout } from "./annotationGeometry";
import { readNoteLook } from "./objectLookRead";
import type { Annotation } from "./types";

/** The text's offset in em, or null when the note has none (a note then draws as it always did). */
export function noteOffsetEm(look: Annotation["look"]): { dx: number; dy: number } | null {
  const l = readNoteLook(look);
  return l && (l.dx !== undefined || l.dy !== undefined) ? { dx: l.dx ?? 0, dy: l.dy ?? 0 } : null;
}

/** `l` with its text's pivot at the dot plus the note's offset (em of the note's own font size, `dy` up). A plain note only. */
export function offsetLayout(l: AnnotationLayout, a: Annotation): AnnotationLayout {
  const off = a.corner ? null : noteOffsetEm(a.look);
  if (!off) return l;
  const em = l.lineHeight / 1.3; // the layout's line height is 1.3 font px
  return { ...l, tx: l.px + off.dx * em, ty: l.py - off.dy * em, align: "left" };
}
