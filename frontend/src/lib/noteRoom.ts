// The room below the plot for an imported note Origin hangs under its axis (TEA `Graph9`'s caption "Changes in NPV (%)", a typed x title).
// The page left the room; the stage's own bottom band holds the tick numbers only, so the note stood past the canvas edge and was never seen.
// The plot reserves it as bottom padding, only where such a note is on the page: a plot without one is built as it always was.
import type uPlot from "uplot";

import { fontPx } from "./annotationFont";
import { readNoteLook } from "./objectLookRead";
import { noteRatio } from "./originTextSize";
import type { Annotation } from "./types";

/** The band under the plot the axis already owns (tick numbers and their gap), px: a note starts below it. */
const AXIS_BAND = 46;
const GAP = 6;
const LINE = 1.3;
/** A note farther above the frame than this share of the plot height is not part of the view (a zoom or an auto-scale): it gets no room. */
const ABOVE_MAX = 0.4;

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
  let need = 0;
  for (const n of a.annotations ?? []) {
    if (!n.id.startsWith("figann-") || n.anchor === "page" || !n.corner || !n.text || !Number.isFinite(n.y)) continue;
    const frac = (n.y - v[0]) / (v[1] - v[0]); // from the bottom edge: below it is negative
    if (!(frac < 0)) continue;
    const look = readNoteLook(n.look);
    const px = n.size ?? fontPx(a.baseFont) * (noteRatio(look) ?? 1);
    const lines = n.text.split("\n").length;
    need = Math.max(need, -frac * plotH + px * LINE * lines + GAP - AXIS_BAND);
  }
  return Math.min(Math.ceil(Math.max(0, need)), Math.floor(a.height * 0.4));
}

/** Extra TOP padding, px, that holds every imported note standing above the plot's top edge (a title Origin hangs over the frame, Catchment `Graph1`'s yellow caption).
 *  The note's corner is its top left and its box hangs down, so the room is the corner's distance above the frame; the export already draws it there. */
export function aboveAxisRoom(a: NoteRoomArgs): number {
  const v = a.vertical;
  if (a.skip || !v || !(v[0] !== v[1]) || ![v[0], v[1]].every(Number.isFinite) || !(a.height > 0)) return 0;
  const plotH = Math.max(1, a.height - AXIS_BAND - 12);
  let need = 0;
  for (const n of a.annotations ?? []) {
    if (!n.id.startsWith("figann-") || n.anchor === "page" || !n.corner || !n.text || !Number.isFinite(n.y)) continue;
    const frac = (n.y - v[0]) / (v[1] - v[0]);
    if (!(frac > 1) || frac - 1 > ABOVE_MAX) continue; // far above the current range (zoomed in): off the view, as any note, no blank band
    need = Math.max(need, (frac - 1) * plotH + GAP);
  }
  return Math.min(Math.ceil(need), Math.floor(a.height * 0.3));
}

/** `opts` with the bottom padding that holds an imported note below the plot (`lims`: the plot's current x and y ranges); unchanged when none is. */
export function withNoteRoom(opts: uPlot.Options, annotations: readonly Annotation[] | undefined, lims: { x?: readonly [number, number] | null; y?: readonly [number, number] | null }, width: number, height: number): void {
  const turned = opts.scales?.x?.ori === 1; // horizontal bars: the vertical axis is X
  const along = turned ? opts.scales?.x : opts.scales?.y;
  const room = belowAxisRoom({
    annotations, vertical: turned ? lims.x : lims.y, width, height, baseFont: "11px sans-serif",
    skip: !!along && (along.dir === -1 || (along.distr ?? 1) !== 1),
  });
  const top = turned ? 0 : aboveAxisRoom({
    annotations, vertical: turned ? lims.x : lims.y, width, height, baseFont: "11px sans-serif",
    skip: !!along && (along.dir === -1 || (along.distr ?? 1) !== 1),
  });
  if (room <= 0 && top <= 0) return;
  const [t, r, bt, l] = opts.padding ?? [null, null, null, null];
  const more = typeof bt === "function" ? (...x: Parameters<typeof bt>) => bt(...x) + room : (bt ?? 0) + room;
  const moreTop = typeof t === "function" ? (...x: Parameters<typeof t>) => t(...x) + top : (t ?? 0) + top;
  opts.padding = [top > 0 ? moreTop : (t ?? null), r ?? null, room > 0 ? more : (bt ?? null), l ?? null];
}
