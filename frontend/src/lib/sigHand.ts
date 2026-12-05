// Significance brackets placed BY HAND on a box, violin, strip or bar plot (plan item 53, S25): in Origin a bracket is an object the user
// puts between two groups, types a text on ("*", "ns", "p = 0.03") and drags up or down. One record per bracket, saved on
// `statMarks.<mode>.sigHand` and validated where it is READ (`cleanSigHand`): a wrong type, a negative width or a list that is too long
// is dropped, never half-drawn.
//
// A record names its two groups by their LABEL, never by position: the brackets follow the groups when the plot is regrouped or the
// columns are reordered, and one whose group is no longer on the plot is simply not drawn (the record stays, so it returns with the
// group). `y` is a value on the plot's value axis and is set only once the user has dragged the bracket; without it the bracket is
// stacked automatically, clear of the data and of every other bracket (`components/Stage/statHandLayout`). A bracket on the same two
// groups as an automatic one REPLACES it: that is how an automatic bracket is "detached" (it keeps its text and stops following the test).
//
// What a bracket says (its text) is a statement about the data, like the test or supplied p-values, so Copy format and the graph
// templates do not carry it (`lib/graphFormatStat`); a duplicated window and the Library's saved figures do.
//
// FORWARD COMPATIBILITY: the key sits inside `statMarks.<mode>`; v0.46.0 keeps only the keys it knows there and draws the automatic
// brackets again (SAFE-DROP, `workspaceForwardCompatStat.ts`).

export interface HandBracket {
  /** Stable key of the record (`h1`, `h2`, ...). */
  id: string;
  /** The two groups' labels, as the plot's own (the order is the order they were picked in). */
  a: string;
  b: string;
  /** What the bracket says. */
  text: string;
  /** Value-axis position, once dragged. */
  y?: number;
  /** Font family; unset = the plot's own. */
  family?: string;
  /** Points. */
  size?: number;
  bold?: boolean;
  /** Hex; unset = the marks' look or the plot's ink. */
  color?: string;
  /** Points. */
  lineWidth?: number;
  /** Percent of the value span: the length of the two end tips. */
  tip?: number;
}

export const MAX_HAND_BRACKETS = 40;
export const MAX_HAND_TEXT = 40;
export const HAND_TEXT_DEFAULT = "*";

const HEX = /^#[0-9a-fA-F]{6}$/;
const inRange = (v: unknown, lo: number, hi: number): v is number => typeof v === "number" && Number.isFinite(v) && v >= lo && v <= hi;
const label = (v: unknown): v is string => typeof v === "string" && v.length > 0 && v.length <= 200;

/** Why `text` cannot be a bracket's text, or null: 1 to 40 characters, no control characters. */
export function handTextProblem(text: string): string | null {
  if (!text.trim()) return "Type the text the bracket should show";
  if (text.length > MAX_HAND_TEXT) return `At most ${MAX_HAND_TEXT} characters`;
  return [...text].some((c) => c.charCodeAt(0) < 32) ? "No control characters" : null;
}

/** The brackets of a saved `sigHand` that validate (an unknown shape gives none). A duplicate id, or the same two groups twice, keeps the first. */
export function cleanSigHand(raw: unknown): HandBracket[] {
  if (!Array.isArray(raw)) return [];
  const out: HandBracket[] = [];
  const ids = new Set<string>();
  for (const r of raw.slice(0, MAX_HAND_BRACKETS)) {
    const o = (typeof r === "object" && r !== null ? r : {}) as Record<string, unknown>;
    if (typeof o.id !== "string" || !o.id || o.id.length > 40 || ids.has(o.id) || !label(o.a) || !label(o.b) || o.a === o.b) continue;
    if (typeof o.text !== "string" || handTextProblem(o.text)) continue;
    if (out.some((x) => (x.a === o.a && x.b === o.b) || (x.a === o.b && x.b === o.a))) continue;
    const e: HandBracket = { id: o.id, a: o.a, b: o.b, text: o.text };
    if (typeof o.y === "number" && Number.isFinite(o.y)) e.y = o.y;
    if (typeof o.family === "string" && o.family.trim() && o.family.length <= 80) e.family = o.family.trim();
    if (inRange(o.size, 1, 200)) e.size = o.size;
    if (o.bold === true) e.bold = true;
    if (typeof o.color === "string" && HEX.test(o.color)) e.color = o.color.toLowerCase();
    if (inRange(o.lineWidth, 0.1, 10)) e.lineWidth = o.lineWidth;
    if (inRange(o.tip, 0, 10)) e.tip = o.tip;
    ids.add(o.id);
    out.push(e);
  }
  return out;
}

/** The next free id. */
export function nextHandId(list: readonly HandBracket[]): string {
  const n = list.reduce((m, h) => Math.max(m, /^h(\d+)$/.test(h.id) ? Number(h.id.slice(1)) : 0), 0);
  return `h${n + 1}`;
}

/** `list` with a bracket between groups `a` and `b` added, or the problem. The same two groups (either order) already have one: refused. */
export function addHand(list: readonly HandBracket[], a: string, b: string, text = HAND_TEXT_DEFAULT, y?: number): { list: HandBracket[]; id: string } | { error: string } {
  if (a === b) return { error: "Pick two different groups" };
  if (list.some((h) => (h.a === a && h.b === b) || (h.a === b && h.b === a))) return { error: "These two groups already have a bracket" };
  if (list.length >= MAX_HAND_BRACKETS) return { error: `At most ${MAX_HAND_BRACKETS} hand brackets` };
  const id = nextHandId(list);
  return { list: [...list, { id, a, b, text, ...(y !== undefined && Number.isFinite(y) ? { y } : {}) }], id };
}

/** `list` with the bracket `id` changed by `patch` (an undefined or false member removes the field). */
export function patchHand(list: readonly HandBracket[], id: string, patch: Partial<Record<keyof HandBracket, unknown>>): HandBracket[] {
  return list.map((h) => {
    if (h.id !== id) return h;
    const out: Record<string, unknown> = { ...h, ...patch, id };
    for (const k of Object.keys(out)) if (out[k] === undefined || out[k] === false) delete out[k];
    return out as unknown as HandBracket;
  });
}

export const removeHand = (list: readonly HandBracket[], id: string): HandBracket[] => list.filter((h) => h.id !== id);
