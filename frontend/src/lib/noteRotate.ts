// A rotated note (`Annotation.look.rot`, degrees, counter-clockwise as matplotlib's `rotation`): the one place that says
// which point it turns about and how a canvas point maps through the turn, shared by the drawing (lib/annotationNoteDraw.ts),
// the hit test and the selection outline. The export turns about the same point (`calc/figure_note_look.py`: the text is
// aligned on its anchor, then rotated about it, `rotation_mode="anchor"`), pinned by `tests/fixtures/wire/note_look.json`.
import { readNoteLook } from "./objectLookRead";
import type { Annotation } from "./types";

export interface Pt { x: number; y: number }
interface Box { left: number; top: number; width: number; height: number }

/** The note's rotation in degrees, 0 for none, a non-finite value or a turned plot (a turned plot draws labels upright). */
export function noteRotation(a: Pick<Annotation, "look">, turned = false): number {
  const r = readNoteLook(a.look)?.rot;
  return !turned && typeof r === "number" && Number.isFinite(r) && r % 360 !== 0 ? r : 0;
}

/** The point the note turns about, canvas px: the point it is placed by, that is the box's left-bottom for a label beside its
 *  dot, and the top-left, top-centre or bottom-centre of an imported text box (`corner`). */
export function notePivot(corner: Annotation["corner"], box: Box): Pt {
  if (!corner) return { x: box.left, y: box.top + box.height };
  const [h, v] = cornerFrac(corner);
  return { x: box.left + box.width * h, y: box.top + box.height * v };
}

/** The point of its box an imported text box is placed by, as fractions `[across, down]`: `true` the top-left, a two-letter corner
 *  (top / bottom / centre, then left / right / centre) the point it names: `"tc"` `[0.5, 0]`, `"br"` `[1, 1]`, `"cc"` `[0.5, 0.5]`. */
export const cornerFrac = (c: true | NonNullable<Annotation["corner"]>): [number, number] => {
  const s = c === true ? "tl" : c;
  return [s[1] === "c" ? 0.5 : s[1] === "r" ? 1 : 0, s[0] === "c" ? 0.5 : s[0] === "b" ? 1 : 0];
};

/** Where a point of the unrotated note is drawn: turned counter-clockwise by `deg` about `pivot` (canvas y runs down). */
export function turnPoint(p: Pt, pivot: Pt, deg: number): Pt {
  const t = (deg * Math.PI) / 180;
  const dx = p.x - pivot.x;
  const dy = p.y - pivot.y;
  return { x: pivot.x + dx * Math.cos(t) + dy * Math.sin(t), y: pivot.y - dx * Math.sin(t) + dy * Math.cos(t) };
}

/** The inverse: the point of the unrotated note that is drawn at `p`. */
export const unturnPoint = (p: Pt, pivot: Pt, deg: number): Pt => turnPoint(p, pivot, -deg);
