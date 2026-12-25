// The notes and drawn shapes an Origin page's colour legend must not cover. The legend's automatic place (`statPageMarks.legendPlace`: Origin's
// own, a free corner, or outside) is one decision read by the layout, the painter and the export request; it judges stars, brackets and boxes
// from the draw, so the objects ride the draw too (`PageMarks.objects`), already moved to the slots they stand on (`lib/statNotePin`), in the
// plot's own units. A note is a point with a size in characters (its box is estimated from that); a shape its bounding box.
import { FIGURE_MARK_ID, FIGURE_NOTE_ID, placeOnAxis, readPin, shiftNote, shiftShape } from "../../lib/statNotePin";
import { STAR_TEXT } from "../../lib/statPageMarks";
import type { Annotation, Shape } from "../../lib/types";
import { useMemo } from "react";

import { useApp } from "../../store/useApp";
import { withBarLegendObjects } from "./statBarLegendPlace";
import { withNoteHeads } from "./statNoteRoom";
import type { StatDrawData } from "./statRender";

/** An object as the legend sees it: a note at (x, y) of `chars` characters, or a box from (x, y) to (x2, y2). */
export type LegendObject = { x: number; y: number; x2?: number; y2?: number; chars?: number; up?: number };

const isStar = (a: Annotation): boolean => (a.corner === "tc" || a.corner === "bc") && STAR_TEXT.test(a.text.trim());

/** The objects that stand on the data axis: pinned to a slot still drawn, or the page's own not yet pinned. Page-anchored ones have no data place. */
function onAxis<T extends Annotation | Shape>(list: readonly T[], keys: readonly string[], prefix: string, shift: (o: T, by: number) => T, xs?: readonly number[]): T[] {
  const loose = list.filter((o) => o.anchor !== "page" && !readPin(o.look) && o.id.startsWith(prefix));
  return [...loose, ...placeOnAxis(list.filter((o) => o.anchor !== "page" && readPin(o.look)), keys, shift, xs).drawn];
}

/** `draw` with the objects in its page marks (`PageMarks.objects`), or `draw` itself when there is no legend or nothing to avoid. */
export function withLegendObjects(draw: StatDrawData | null, annotations: readonly Annotation[], shapes: readonly Shape[]): StatDrawData | null {
  if (!draw || (draw.mode !== "box" && draw.mode !== "violin" && draw.mode !== "strip")) return draw;
  const pm = draw.pageMarks;
  if (!pm?.legend || (!annotations.length && !shapes.length) || !draw.slots?.length) return draw;
  const keys = draw.slots.map((s) => s.key ?? "");
  const xs = draw.slots.every((s) => typeof s.x === "number") ? draw.slots.map((s) => s.x as number) : undefined;
  const notes = onAxis(annotations.filter((a) => !isStar(a)), keys, FIGURE_NOTE_ID, shiftNote, xs);
  const marks = onAxis(shapes, keys, FIGURE_MARK_ID, shiftShape, xs);
  const objects: LegendObject[] = [
    ...notes.filter((a) => Number.isFinite(a.x) && Number.isFinite(a.y)).map((a): LegendObject => ({ x: a.x, y: a.y, chars: Math.max(...a.text.split("\n").map((l) => l.length), 1) })),
    ...marks.map((s): LegendObject => {
      const px = [s.x1, s.x2, ...(s.pts ?? []).map((p) => p[0])];
      const py = [s.y1, s.y2, ...(s.pts ?? []).map((p) => p[1])];
      return { x: Math.min(...px), y: Math.min(...py), x2: Math.max(...px), y2: Math.max(...py) };
    }),
  ];
  return objects.length ? ({ ...draw, pageMarks: { ...pm, objects } } as StatDrawData) : draw;
}

/** The stage's draw with the plot's notes and shapes stamped on (`withLegendObjects`). */
export function useLegendObjects(draw: StatDrawData | null): StatDrawData | null {
  const annotations = useApp((s) => s.annotations);
  const shapes = useApp((s) => s.shapes);
  return useMemo(() => withNoteHeads(draw?.mode === "bar" ? withBarLegendObjects(draw, annotations, shapes) : withLegendObjects(draw, annotations, shapes), annotations), [draw, annotations, shapes]);
}
