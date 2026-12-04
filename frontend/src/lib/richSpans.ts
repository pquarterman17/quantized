// Colour, size, font and underline for a PART of a text (plan item P47): the app's little markup grows four span tags,
//   <color=#cc0000>…</color>   <size=18>…</size> (points)   <font=DejaVu Serif>…</font>   <u>…</u>
// which nest. They live in a SECOND key beside the plain text (`TitleLook.rich`), never in the plain one: release v0.46.0 parses
// a label it does not understand as ONE literal text node (`parseRichText`: ok false, the whole source), so markup in the plain
// key would print raw there. The plain key holds the text without the tags (math `$…$` stays, v0.46.0 draws that), and the rich
// source is used only while `stripSpans(rich)` equals the plain text: a plain text edited anywhere else makes the rich one stale,
// and a stale one is ignored, never drawn. The export twin is `calc/rich_spans.py`; both read `tests/fixtures/wire/rich_spans.json`.
// LAZY: the Axis popup, the Titles card, the title plugin; nothing here is eager.

import { cssFamily } from "./annotationFont";
import { richLabelAst, type RichNode, type RunStyle } from "./richtext";
import { TITLE_FAMILY } from "./titleLook";

export interface Run { text: string; st: RunStyle }

const HEX = /^#[0-9a-fA-F]{6}$/;
const TAG = /<(\/?)(color|size|font|u)(?:=([^<>]*))?>/g;
export const RICH_MAX = 600;
export const SIZE_PT: readonly [number, number] = [4, 96];

type Open = { tag: string; st: RunStyle };

/** The tag's style, or null when its value is not valid (the tag is then literal text). */
function openStyle(tag: string, v: string | undefined): RunStyle | null {
  if (tag === "u") return v === undefined ? { u: true } : null;
  if (v === undefined) return null;
  if (tag === "color") return HEX.test(v) ? { color: v.toLowerCase() } : null;
  if (tag === "size") {
    const n = Number(v);
    return /^\d+(\.\d+)?$/.test(v) && n >= SIZE_PT[0] && n <= SIZE_PT[1] ? { pt: n } : null;
  }
  return TITLE_FAMILY.test(v) ? { family: v } : null;
}

/** The runs of `src`, or null when it has no valid span tag or its tags do not nest and close (then it is plain text, as typed). */
export function parseSpans(src: string): Run[] | null {
  if (src.length > RICH_MAX || !src.includes("<")) return null;
  const runs: Run[] = [];
  const stack: Open[] = [];
  let last = 0;
  let any = false;
  const push = (text: string): void => {
    if (!text) return;
    const st: RunStyle = {};
    for (const o of stack) Object.assign(st, o.st);
    const prev = runs[runs.length - 1];
    if (prev && JSON.stringify(prev.st) === JSON.stringify(st)) prev.text += text;
    else runs.push({ text, st });
  };
  for (const m of src.matchAll(TAG)) {
    const [whole, close, tag, value] = m;
    const idx = m.index ?? 0;
    if (close) {
      if (value !== undefined || stack[stack.length - 1]?.tag !== tag) return null;
      push(src.slice(last, idx));
      stack.pop();
    } else {
      const st = openStyle(tag, value);
      if (!st) continue; // an invalid tag is just text
      push(src.slice(last, idx));
      stack.push({ tag, st });
    }
    any = true;
    last = idx + whole.length;
  }
  if (!any || stack.length) return null;
  push(src.slice(last));
  return runs.length ? runs : null; // tags around no text: nothing to draw, plain text
}

/** `src` without its valid span tags (what the plain key holds); `src` itself when it has none or they do not nest. */
export function stripSpans(src: string): string {
  const runs = parseSpans(src);
  return runs ? runs.map((r) => r.text).join("") : src;
}

export const hasSpans = (src: string): boolean => parseSpans(src) !== null;

/** `rich` when it is a valid span source for exactly this plain text, else undefined (stale or damaged: ignored). */
export function richFor(rich: string | undefined, plain: string): string | undefined {
  return rich && parseSpans(rich) && stripSpans(rich) === plain ? rich : undefined;
}

const styled = (nodes: RichNode[], st: RunStyle): RichNode[] =>
  nodes.map((n) => {
    if (n.kind === "text") return { ...n, st };
    if (n.kind === "sub" || n.kind === "sup") return { ...n, children: styled(n.children, st) };
    if (n.kind === "frac") return { ...n, num: styled(n.num, st), den: styled(n.den, st) };
    if (n.kind === "sqrt") return { ...n, radicand: styled(n.radicand, st), index: n.index && styled(n.index, st) };
    return n;
  });

/** The AST of a span source: each run parsed by the shared label parser (a run with invalid math stays literal), then given its
 *  style. Null when `src` has no valid spans. */
export function spanAst(src: string): RichNode[] | null {
  const runs = parseSpans(src);
  if (!runs) return null;
  const hasSt = (st: RunStyle): boolean => Object.keys(st).length > 0;
  return runs.flatMap((r) => {
    const nodes = richLabelAst(r.text) ?? [{ kind: "text" as const, text: r.text, italic: false }];
    return hasSt(r.st) ? styled(nodes, r.st) : nodes;
  });
}

/** The text a node list shows, flattened: two sources of one text have the same flat text. */
export const flatText = (nodes: RichNode[]): string =>
  nodes.map((n) => (n.kind === "text" ? n.text : n.kind === "sub" || n.kind === "sup" ? flatText(n.children) : n.kind === "frac" ? flatText(n.num) + flatText(n.den) : n.kind === "sqrt" ? flatText(n.radicand) : n.op)).join("");

/** The CSS of a run's style for DOM surfaces (the plot title, the editor preview). */
export function runCss(st: RunStyle | undefined): Record<string, string> {
  return {
    ...(st?.color ? { color: st.color } : {}),
    ...(st?.pt ? { fontSize: `${(st.pt * 4) / 3}px` } : {}),
    ...(st?.family ? { fontFamily: cssFamily(st.family) } : {}),
    ...(st?.u ? { textDecoration: "underline" } : {}),
  };
}

/** `src` with `[start, end)` wrapped in one tag (the editor's button): an empty selection inserts the empty pair with the caret between. */
export function wrapSpan(src: string, start: number, end: number, tag: "color" | "size" | "font" | "u", value?: string): { value: string; cursor: number } {
  const open = value === undefined ? `<${tag}>` : `<${tag}=${value}>`;
  const close = `</${tag}>`;
  const value2 = src.slice(0, start) + open + src.slice(start, end) + close + src.slice(end);
  return { value: value2, cursor: start === end ? start + open.length : end + open.length + close.length };
}

// ── A note's text: lines, each with its own spans ────────────────────────────────────────────────────────────────

const LINES = /\r?\n/;

/** The span source of each line of a note, or undefined when `rich` is not exactly this note's text (stale or damaged) or
 *  carries no span at all. The tags of one line close in that line. `calc.rich_spans`/`figure_rich_notes.note_run_lines` is the twin. */
export function richLines(rich: string | undefined, plain: string): string[] | undefined {
  if (!rich || rich.length > RICH_MAX) return undefined;
  const src = rich.split(LINES);
  const txt = plain.split(LINES);
  if (src.length !== txt.length || src.some((s, i) => stripSpans(s) !== txt[i])) return undefined;
  return src.some(hasSpans) ? src : undefined;
}

/** The AST of one note line: its span version when `richLine` is given, else the shared label parse (null = plain). */
export const lineAst = (line: string, richLine: string | undefined): RichNode[] | null => (richLine ? spanAst(richLine) : line ? richLabelAst(line) : null);

/** A note's source as the field holds it (`\n` for a break, per line) back to the plain text and the span source to store. */
export function splitNoteSource(src: string): { text: string; rich: string | undefined } {
  const text = src.split(LINES).map(stripSpans).join("\n");
  return { text, rich: src.split(LINES).some(hasSpans) ? src : undefined };
}
