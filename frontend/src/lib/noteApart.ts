// How an imported note stands beside the plot's other notes, beyond its own frame (`annotationLayout`). The export does
// the same (`calc/figure_note_frame.py`).

import type { Annotation } from "./types";

/** The same note twice on one spot (Origin pages hold such copies): one note to see, so neither makes room for the other. */
export const sameNote = (a: Annotation, b: Annotation): boolean =>
  a.text === b.text && a.x === b.x && a.y === b.y && a.axis === b.axis && a.corner === b.corner && a.size === b.size;

/** The imported notes among `peers`, each once. */
export const distinctNotes = (peers: readonly Annotation[]): Annotation[] =>
  peers.filter((p) => p.id.startsWith("figann-")).filter((p, i, all) => all.findIndex((q) => sameNote(p, q)) === i);
