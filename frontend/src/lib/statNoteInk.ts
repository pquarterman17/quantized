// An imported note or shape Origin drew in black is drawn in the theme's ink on a dark stage (as the axis lines are), on the SCREEN only: the
// stored colour is untouched and the export keeps Origin's black on its white paper. A light stage keeps true black (`resolveDrawColor`).
import { resolveDrawColor } from "../../lib/contrastColor";
import { FIGURE_MARK_ID, FIGURE_NOTE_ID } from "../../lib/statNotePin";
import type { Annotation, Shape } from "../../lib/types";

export function inkedNote(a: Annotation, dark: boolean, ink: string): Annotation {
  const c = a.look?.color;
  if (!dark || !a.id.startsWith(FIGURE_NOTE_ID) || !c) return a;
  const r = resolveDrawColor(c, true, ink);
  return r === c ? a : { ...a, look: { ...a.look, color: r } };
}

export function inkedShape(s: Shape, dark: boolean, ink: string): Shape {
  if (!dark || !s.id.startsWith(FIGURE_MARK_ID)) return s;
  const stroke = s.stroke ? resolveDrawColor(s.stroke, true, ink) : s.stroke;
  const fill = s.fill && s.fill !== "none" ? resolveDrawColor(s.fill, true, ink) : s.fill;
  return stroke === s.stroke && fill === s.fill ? s : { ...s, ...(stroke !== undefined ? { stroke } : {}), ...(fill !== undefined ? { fill } : {}) };
}
