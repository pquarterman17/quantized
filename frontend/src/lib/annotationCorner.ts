// An imported Origin note is a plain text box (F-347): its (x, y) is the TOP-LEFT corner of the text, there is no
// anchor dot, and a line break starts a new line. This module measures that box; `annotationLayout`
// (lib/annotationGeometry.ts) places it with the same line height every annotation uses, and the export draws the
// same box (`calc/figure_note_text.py`; the shared case is `tests/fixtures/wire/note_corner.json`).
// Lazy: only the annotation chunk imports it.
import { lineAst } from "./richSpansEdit";
import type { RichNode } from "./richtext";
import { measureRich, type RichFont } from "./richtextCanvas";

/** One line of a corner note: its text, its rich-text parse (null = plain) and its measured width. */
export interface CornerRow {
  text: string;
  rich: RichNode[] | null;
  width: number;
}

/** The lines of a note, each measured against its OWN `$...$` parse (the draw pass renders the same parse, so a hit
 *  box can never be wider than the glyphs). `ctx.font` must already be the annotation's font. */
export function cornerRows(ctx: CanvasRenderingContext2D, text: string, font: RichFont, spans?: string[]): CornerRow[] {
  return text.split(/\r?\n/).map((line, i) => {
    const rich = lineAst(line, spans?.[i]); // a line with colour / size / font / underline spans is measured and drawn as those runs
    const width = !line ? 0 : rich ? measureRich(ctx, rich, font) : ctx.measureText(line).width;
    return { text: line, rich, width };
  });
}
