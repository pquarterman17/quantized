// A note's popup look on the export wire (`calc/figure_note_look.py`): the keys the Figure Builder's annotation editor shares.
import type { Annotation } from "./types";

export function noteLookWire(look: NonNullable<Annotation["look"]>): { family?: string; bold?: true; italic?: true; rotate?: number } {
  return {
    ...(look.family ? { family: look.family } : {}),
    ...(look.b ? { bold: true as const } : {}),
    ...(look.i ? { italic: true as const } : {}),
    ...(look.rot ? { rotate: look.rot } : {}),
  };
}
