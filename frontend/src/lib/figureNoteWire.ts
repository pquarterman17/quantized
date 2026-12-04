// A plot's notes and drawn shapes on the export wire (the `annotations` and `shapes` of `FigureOverrides`). Moved out of
// `figureViewOverrides.ts` unchanged so that the statistics figures (`components/Stage/statNoteWire.ts`) post the same objects
// the X-Y plot's figure does, through one mapping.
import { annotationSizePt } from "./figureOverrides";
import { noteLookWire, noteWidth } from "./noteLookWire";
import { shapeLookWire } from "./shapeLookWire";
import { isMeasureKind, measureFields } from "./shapeMeasureFields";
import type { Annotation, Shape } from "./types";

export const annotationsWire = (list: readonly Annotation[]) =>
  list
    .filter((a) => Number.isFinite(a.x) && Number.isFinite(a.y))
    .map((a) => ({
      x: a.x,
      y: a.y,
      text: a.text,
      ...(a.size ? { size: annotationSizePt(a.size) } : {}),
      ...noteLookWire(a.look), // the note's own colour (F-471) and the popup's look: family, bold, italic, rotation; on the wire only, never a saved override
      ...(a.anchor === "page" ? { anchor: "page" as const } : {}),
      ...(a.frame ? { frame: noteWidth(a.look) === undefined ? a.frame : { ...a.frame, width: noteWidth(a.look) } } : {}),
      ...(a.dot === false ? { dot: false as const } : {}),
      ...(a.corner ? { corner: a.corner === "tc" || a.corner === "bc" ? a.corner : (true as const) } : {}),
    }));

export const shapesWire = (list: readonly Shape[]) =>
  list
    .filter((s) => [s.x1, s.y1, s.x2, s.y2].every(Number.isFinite))
    .map((s) => ({
      kind: s.kind,
      x1: s.x1,
      y1: s.y1,
      x2: s.x2,
      y2: s.y2,
      ...(s.anchor === "page" && !isMeasureKind(s.kind) ? { anchor: "page" as const } : {}),
      ...measureFields(s, s.kind),
      ...(s.stroke ? { stroke: s.stroke } : {}),
      ...(s.fill ? { fill: s.fill } : {}),
      ...(s.opacity != null ? { opacity: s.opacity } : {}),
      ...(s.width != null ? { width: s.width } : {}),
      ...(s.dash ? { dash: s.dash } : {}),
      ...shapeLookWire(s.look), // heads and dash style (plan item 56)
    }));
