// A note's look on the export wire (`calc/figure_note_look.py`): the keys the Figure Builder's annotation editor shares. Read through
// `readNoteLook`, so a damaged look sends nothing the server would refuse.
import { readNoteLook } from "./objectLookRead";
import type { Annotation } from "./types";

export function noteLookWire(raw: Annotation["look"]): { color?: string; family?: string; bold?: true; italic?: true; rotate?: number } {
  const look = readNoteLook(raw);
  if (!look) return {};
  return {
    ...(look.color ? { color: look.color } : {}),
    ...(look.family ? { family: look.family } : {}),
    ...(look.b ? { bold: true as const } : {}),
    ...(look.i ? { italic: true as const } : {}),
    ...(look.rot ? { rotate: look.rot } : {}),
  };
}

/** The frame's line width in points, if the look sets one. */
export const noteWidth = (raw: Annotation["look"]): number | undefined => readNoteLook(raw)?.bw;
