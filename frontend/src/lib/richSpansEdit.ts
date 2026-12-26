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

/** `src` with the tags that are open at a line break closed before it and opened again after it: every line's
 *  tags close in that line (what a note line and `stripSpans` of one line need). Unclosed tags: `src` as it is. */
function closeAtBreaks(src: string): string {
  const open: { tag: string; whole: string }[] = [];
  const out = src.replace(/<(\/?)(color|size|font|u)(?:=[^<>]*)?>|\r?\n/g, (whole: string, close?: string, tag?: string) => {
    if (tag === undefined) return `${[...open].reverse().map((o) => `</${o.tag}>`).join("")}\n${open.map((o) => o.whole).join("")}`;
    if (close) {
      if (open[open.length - 1]?.tag === tag) open.pop();
    } else if (hasSpans(`${whole}x</${tag}>`)) open.push({ tag, whole });
    return whole;
  });
  if (open.length) return src;
  let tidy = out;
  for (let was = ""; was !== tidy; ) [was, tidy] = [tidy, tidy.replace(/<(color|size|font|u)(?:=[^<>]*)?><\/\1>/g, "")];
  return tidy;
}

/** A note's source as the field holds it (`\n` for a break, per line) back to the plain text and the span source to store. */
export function splitNoteSource(src: string): { text: string; rich: string | undefined } {
  const lines = closeAtBreaks(src);
  const text = lines.split(LINES).map(stripSpans).join("\n");
  return { text, rich: lines.split(LINES).some(hasSpans) ? lines : undefined };
}

/** The AST of one note line: its span version when `richLine` is given, else the shared label parse (null = plain). */
export const lineAst = (line: string, richLine: string | undefined): RichNode[] | null => (richLine ? spanAst(richLine) : line ? richLabelAst(line) : null);
