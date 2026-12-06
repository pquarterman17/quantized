// The note under a Stat histogram (the values its fixed bins left out, a fitted curve's parameters), drawn INSIDE the canvas in a
// band the plot leaves for it, so it never covers the X tick labels or the X title (it used to be the stage's floating card).
// The text is wrapped by its measured width (the figure face is proportional), and `noteBand` and the painter
// use the same wrap, so the room reserved is the room drawn.

import { figureFont, type TextSizes } from "../../lib/niceTicks";
import { numericBottom } from "./statTextLayout";
import { charWidth, textWidth } from "../../lib/figureTextWidth";

const PAD = 8;

/** `note` wrapped to a `w` px wide canvas, one string per line (a `;` ends a clause, a long clause wraps at spaces). */
export function noteLines(note: string | undefined, w: number, t: TextSizes): string[] {
  if (!note) return [];
  const room = Math.max(12 * charWidth(t.tick), w - 2 * PAD); // never narrower than 12 characters, as before
  const lines: string[] = [];
  for (const clause of note.split("\n")) {
    let line = "";
    for (const word of clause.split(" ")) {
      if (line && textWidth(`${line} ${word}`, t.tick) > room) { lines.push(line); line = word; } else line = line ? `${line} ${word}` : word;
    }
    if (line) lines.push(line);
  }
  return lines;
}

const lineHeight = (t: TextSizes): number => Math.round(t.tick * 1.35);

/** The extra bottom margin the note needs (0 for no note). */
export function noteBand(note: string | undefined, w: number, t: TextSizes): number {
  const n = noteLines(note, w, t).length;
  return n ? n * lineHeight(t) + 6 : 0;
}

/** Paint the note under the X title, `rect` being the plot area (its `t` the text sizes of the canvas). */
export function drawHistNote(ctx: CanvasRenderingContext2D, rect: { x: number; y: number; w: number; h: number }, note: string | undefined, canvasW: number, t: TextSizes, muted: string): void {
  const lines = noteLines(note, canvasW, t);
  if (!lines.length) return;
  ctx.font = figureFont(t.tick);
  ctx.fillStyle = muted;
  ctx.textAlign = "left";
  ctx.textBaseline = "top";
  const top = rect.y + rect.h + numericBottom(t) + 4;
  lines.forEach((l, i) => ctx.fillText(l, PAD, top + i * lineHeight(t)));
}
