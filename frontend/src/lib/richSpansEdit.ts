// Rich-text note helpers only the lazy note editor and annotation drawing call. Split out of `richSpans.ts` to keep them out of the entry chunk.

import { cssFamily } from "./annotationFont";
import { hasSpans, LINES, RICH_MAX, spanAst, stripSpans } from "./richSpans";
import { richLabelAst, type RichNode, type RunStyle } from "./richtext";

/** `src` with `[start, end)` wrapped in one tag (the editor's button): an empty selection inserts the empty pair with the caret between. */
export function wrapSpan(src: string, start: number, end: number, tag: "color" | "size" | "font" | "u", value?: string): { value: string; cursor: number } {
  const open = value === undefined ? `<${tag}>` : `<${tag}=${value}>`;
  const close = `</${tag}>`;
  const value2 = src.slice(0, start) + open + src.slice(start, end) + close + src.slice(end);
  return { value: value2, cursor: start === end ? start + open.length : end + open.length + close.length };
}

/** The span source of each line of a note, or undefined when `rich` is not exactly this note's text (stale or damaged) or
 *  carries no span at all. The tags of one line close in that line. `calc.rich_spans`/`figure_rich_notes.note_run_lines` is the twin. */
export function richLines(rich: string | undefined, plain: string): string[] | undefined {
  if (!rich || rich.length > RICH_MAX) return undefined;
  const src = rich.split(LINES);
  const txt = plain.split(LINES);
  if (src.length !== txt.length || src.some((s, i) => stripSpans(s) !== txt[i])) return undefined;
  return src.some(hasSpans) ? src : undefined;
}

/** The CSS of a run's style for DOM surfaces (the plot title, the editor preview). */
export function runCss(st: RunStyle | undefined): Record<string, string> {
  return {
    ...(st?.color ? { color: st.color } : {}),
    ...(st?.pt ? { fontSize: `${(st.pt * 4) / 3}px` } : {}),
    ...(st?.family ? { fontFamily: cssFamily(st.family) } : {}),
    ...(st?.u ? { textDecoration: "underline" } : {}),
  };
}

/** A note's source as the field holds it (`\n` for a break, per line) back to the plain text and the span source to store. */
export function splitNoteSource(src: string): { text: string; rich: string | undefined } {
  const text = src.split(LINES).map(stripSpans).join("\n");
  return { text, rich: src.split(LINES).some(hasSpans) ? src : undefined };
}

/** The AST of one note line: its span version when `richLine` is given, else the shared label parse (null = plain). */
export const lineAst = (line: string, richLine: string | undefined): RichNode[] | null => (richLine ? spanAst(richLine) : line ? richLabelAst(line) : null);
