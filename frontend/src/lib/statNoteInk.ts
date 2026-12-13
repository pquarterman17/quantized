// An imported note or shape Origin drew in black is drawn in the theme's ink on a dark stage (as the axis lines are), on the Stat Stage and the X-Y plot, on the SCREEN only: the
// stored colour is untouched and the export keeps Origin's black on its white paper. A light stage keeps true black (`resolveDrawColor`).
import { resolveDrawColor } from "./contrastColor";
import { FIGURE_MARK_ID, FIGURE_NOTE_ID } from "./statNotePin";
import type { Annotation, Shape } from "./types";

export function inkedNote(a: Annotation, dark: boolean, ink: string): Annotation {
  const c = a.look?.color;
  // a note with its own face (a fill, F-1003) keeps the colour it was drawn in on that face: light ink on Origin's white box would vanish
  if (!dark || !a.id.startsWith(FIGURE_NOTE_ID) || !c || (a.frame?.fill && a.frame.fill !== "none")) return a;
  const r = resolveDrawColor(c, true, ink);
  return r === c ? a : { ...a, look: { ...a.look, color: r } };
}

/** `resolved` (a colour `resolveDrawColor` picked for `own`) with `own`'s alpha: the substitution reads the colour without its alpha, so a
 *  fully transparent black fill (an Origin ellipse with no fill, `#00000000`) came back as solid ink and covered the text under it. */
function keepAlpha(own: string, resolved: string): string {
  const alpha = /^#[0-9a-f]{6}([0-9a-f]{2})$/i.exec(own)?.[1];
  if (!alpha || resolved === own) return resolved;
  return /^#[0-9a-f]{6}$/i.test(resolved) ? resolved + alpha : alpha === "00" ? own : resolved;
}

export function inkedShape(s: Shape, dark: boolean, ink: string): Shape {
  if (!dark || !s.id.startsWith(FIGURE_MARK_ID)) return s;
  const stroke = s.stroke ? keepAlpha(s.stroke, resolveDrawColor(s.stroke, true, ink)) : s.stroke;
  const fill = s.fill && s.fill !== "none" ? keepAlpha(s.fill, resolveDrawColor(s.fill, true, ink)) : s.fill;
  return stroke === s.stroke && fill === s.fill ? s : { ...s, ...(stroke !== undefined ? { stroke } : {}), ...(fill !== undefined ? { fill } : {}) };
}

/** The notes of an X-Y plot with the imported ones inked; the very same array when none changes (a plot nobody touched is built as before). */
export function inkedNotes<T extends Annotation>(list: readonly T[], dark: boolean, ink: string): readonly T[] {
  if (!dark) return list;
  const out = list.map((a) => inkedNote(a, true, ink) as T);
  return out.some((a, i) => a !== list[i]) ? out : list;
}

/** The shapes of an X-Y plot with the imported ones inked; the same array when none changes. */
export function inkedShapes<T extends Shape>(list: readonly T[] | undefined, dark: boolean, ink: string): T[] | undefined {
  if (!list || !dark) return list as T[] | undefined;
  const out = list.map((s) => inkedShape(s, true, ink) as T);
  return out.some((s, i) => s !== list[i]) ? out : (list as T[]);
}
