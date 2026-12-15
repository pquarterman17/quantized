// The room below the plot for an imported note Origin hangs under its axis (TEA `Graph9`'s caption "Changes in NPV (%)", a typed x title).
// The page left the room; the stage's own bottom band holds the tick numbers only, so the note stood past the canvas edge and was never seen.
// The plot reserves it as bottom padding, only where such a note is on the page: a plot without one is built as it always was.
import { fontPx } from "./annotationFont";
import { readNoteLook } from "./objectLookRead";
import type { Annotation } from "./types";

/** The band under the plot the axis already owns (tick numbers and their gap), px: a note starts below it. */
const AXIS_BAND = 46;
const GAP = 6;
const LINE = 1.3;

export interface NoteRoomArgs {
  annotations: readonly Annotation[] | undefined;
  /** The scale the notes' y runs along, as drawn: the Y scale, or the X scale of a turned plot. `[from, to]` as given (first = at the bottom). */
  vertical: readonly [number, number] | null | undefined;
  /** The scale is logarithmic or reversed: no estimate (the note is placed where the scale puts it). */
  skip: boolean;
  /** The plot's whole canvas, px, and the base note font. */
  width: number;
  height: number;
  baseFont: string;
}

/** Extra bottom padding, px, that holds every imported note standing below the plot's bottom edge (0: none, or not estimable). */
export function belowAxisRoom(a: NoteRoomArgs): number {
  const v = a.vertical;
  if (a.skip || !v || !(v[0] !== v[1]) || ![v[0], v[1]].every(Number.isFinite) || !(a.height > 0)) return 0;
  const plotH = Math.max(1, a.height - AXIS_BAND - 12);
  const plotW = Math.max(1, a.width - 70);
  let need = 0;
  for (const n of a.annotations ?? []) {
    if (!n.id.startsWith("figann-") || n.anchor === "page" || !n.corner || !n.text || !Number.isFinite(n.y)) continue;
    const frac = (n.y - v[0]) / (v[1] - v[0]); // from the bottom edge: below it is negative
    if (!(frac < 0)) continue;
    const look = readNoteLook(n.look);
    const px = n.size ?? (look?.pt && look.fw ? Math.max(fontPx(a.baseFont), (look.pt * plotW) / look.fw) : fontPx(a.baseFont));
    const lines = n.text.split("\n").length;
    need = Math.max(need, -frac * plotH + px * LINE * lines + GAP - AXIS_BAND);
  }
  return Math.min(Math.ceil(Math.max(0, need)), Math.floor(a.height * 0.4));
}
