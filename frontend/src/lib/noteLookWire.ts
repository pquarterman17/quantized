// A note's look on the export wire (`calc/figure_note_look.py`): the keys the Figure Builder's annotation editor shares. Read through
// `readNoteLook`, so a damaged look sends nothing the server would refuse.
import { lookWire, readNoteLook } from "./objectLookRead";
import type { Annotation } from "./types";

export const noteLookWire = (raw: Annotation["look"]): { color?: string; family?: string; bold?: true; italic?: true; rotate?: number; rich?: string; dx?: number; dy?: number; auto?: number; pulled?: true } =>
  lookWire(readNoteLook(raw), { color: "color", family: "family", b: "bold", i: "italic", rot: "rotate", rich: "rich", dx: "dx", dy: "dy", auto: "auto", pulled: "pulled" });

/** The frame's line width in points, if the look sets one. */
export const noteWidth = (raw: Annotation["look"]): number | undefined => readNoteLook(raw)?.bw;
