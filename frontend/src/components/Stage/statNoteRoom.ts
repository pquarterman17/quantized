// The top margin a statistics plot needs for an imported note that stands ABOVE its frame: an Origin page's caption typed over the graph.
// The figure has the room; the screen canvas starts at its own top edge, so without a margin the note is painted off it (unseen).
// Read from the page's fixed Y range only: an autoscaled axis says nothing about where "above" is. Pure; `plotRect` reads it.
import { FIGURE_NOTE_ID } from "../../lib/statNotePin";
import type { Annotation } from "../../lib/types";
import { barLegendDomain } from "./statBarLegendPlace";
import { noteSizePx } from "./statNoteFrame";
import { isTop } from "./statNoteKeepInside";
import type { StatDrawData } from "./statRender";

/** Room kept between the note and the canvas edge, px. */
const EDGE_PX = 2;
/** A note's line height, as a share of its size. */
const LINE = 1.25;
/** The share of the plot's height a note's room may take at most. */
const MOST = 0.3;

type Stamped = StatDrawData & { noteHeads?: readonly Annotation[] };

/** `draw` carrying the plot's imported data notes, so the layout can make room for one above the frame; `draw` itself when there is none. */
export function withNoteHeads(draw: StatDrawData | null, annotations: readonly Annotation[]): StatDrawData | null {
  if (!draw) return draw;
  const noteHeads = annotations.filter((a) => a.id.startsWith(FIGURE_NOTE_ID) && a.anchor !== "page" && !!a.corner && !!a.text && Number.isFinite(a.y));
  return noteHeads.length ? ({ ...draw, noteHeads } as Stamped) : draw;
}

/** How far above its stored point a note of `lines` lines of `px` reaches: a top corner's text hangs below the point. */
function reach(corner: Annotation["corner"], lines: number, px: number): number {
  const h = lines * px * LINE;
  return corner === "cc" ? h / 2 : typeof corner === "string" && corner.startsWith("b") ? h : 0;
}

function valueRange(d: StatDrawData): readonly [number, number] | null {
  const y = d.axes?.y;
  if (y && (y.scale !== "linear" || y.reversed)) return null;
  const [lo, hi] = y?.lim ?? [null, null];
  if (lo !== null && hi !== null) return lo < hi ? [lo, hi] : null;
  return d.mode === "bar" ? barLegendDomain(d) : null;
}

/** The extra px of top margin the notes above the frame need over `margin`, for a plot frame of height `h` with tick labels `tick` px. */
export function noteRoom(d: StatDrawData | null, h: number, tick: number, margin: number): number {
  const notes = (d as Stamped | null)?.noteHeads;
  const range = d && notes ? valueRange(d) : null;
  if (!notes || !range) return 0;
  const [lo, hi] = range;
  let extra = 0;
  for (const n of notes) {
    const over = (n.y - hi) / (hi - lo); // above the frame, in frame heights
    if (!(over > 0)) continue;
    const lines = n.text.split("\n").length;
    const px = n.size ?? noteSizePx(n, tick) ?? tick + 3;
    const up = reach(n.corner, lines, px) + EDGE_PX - margin;
    extra = Math.max(extra, Math.ceil((over * h + up) / (1 + over))); // the frame shrinks by the room, and the note comes down with it
    if (isTop(n.corner)) extra = Math.max(extra, Math.ceil(lines * px * LINE + 1 + EDGE_PX - margin)); // and it ends above the frame (`keepInside`)
  }
  return Math.min(extra, Math.floor(h * MOST));
}
