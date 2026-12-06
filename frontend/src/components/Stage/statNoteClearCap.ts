// A significance letter Origin put over a bar stays clear of that bar's error-bar cap at any plot height, on the screen and in the export.
//
// Origin writes the letter's place in data units (a little above the cap of ITS picture); the text itself has a size in points. On a short plot
// the same data distance is fewer pixels than the letter is tall, so the letter's box reaches down over the cap. The rule: a letter that
// stands over a bar (its anchor inside the bar's share of the slot) and whose anchor is at or above the bar's cap is raised, never lowered,
// until the bottom of its box clears the cap by CAP_GAP_PT. A note anywhere else, and a letter that is clear already, stays where it is.
//
// The screen lifts in px (`liftLetters`); the export gets the cap's value (`clear_cap`, `statNoteWire`) and lifts in points
// (`calc/figure_stat_note_lift.py`). Both are `liftedTop`, pinned by `tests/fixtures/wire/stat_note_lift.json`.
import { barGeometry, barRule } from "../../lib/barGeometry";
import { DEFAULT_VALUE_PT, GAP_PT } from "../../lib/barValues";
import { stackedTotal } from "../../lib/barMatrix";
import { FIGURE_MARK_ID, FIGURE_NOTE_ID } from "../../lib/statNotePin";
import type { Annotation, Shape } from "../../lib/types";
import { barErrorHalf, drawMarks } from "./statDrawMarks";
import { boxCaps } from "./statNoteClearCapBox";
import type { StatDrawData } from "./statRender";

/** The clear gap between the cap and the bottom of a letter's box, points (the export's unit; the screen draws it at 4/3 px a point). */
export const CAP_GAP_PT = 3;
/** The line height of a corner note, in its font size (`calc.figure_note_text.CORNER_LINE_SPACING`, the canvas' fontPx * 1.3). */
export const NOTE_LINE = 1.3;
/** A "letter" is a short single line (A, b, ab, AB, a*); a longer note is text, not a significance letter. */
const MAX_LETTER_CHARS = 8;

/** The top of the note's box with its bottom `gap` over the cap, all in one unit with y UP: the note's top, or higher when it must be. */
export const liftedTop = (top: number, cap: number, size: number, gap: number): number => Math.max(top, cap + gap + NOTE_LINE * size);

/** Letters stacked over one bar (Origin writes "b" above "A") keep their order and stay apart: the lowest clears the cap, each next one clears the
 *  one under it, and none of them crosses `others` (lines of the plot over the same bar: a bracket, the frame's top edge): a box a line would cross
 *  is lifted to sit over that line, by the gap. `tops`, `sizes`, `cap` and `others` in one unit, y up; the lifted tops come back in the order given. */
export function liftedStack(tops: readonly number[], cap: number, sizes: readonly number[], gap: number, others: readonly number[] = []): number[] {
  const out = [...tops];
  const lines = others.filter((o) => o > cap).sort((x, y) => x - y);
  let prev: number | null = null;
  [...tops.keys()].sort((a, b) => tops[a]! - tops[b]!).forEach((i) => {
    const h = NOTE_LINE * sizes[i]!;
    let t = Math.max(tops[i]!, cap + gap + h, prev === null ? -Infinity : prev + h);
    for (const o of lines) if (o < t && t - h < o + gap) t = o + gap + h;
    out[i] = t;
    prev = t;
  });
  return out;
}

/** One bar of a bar chart: its share of the category's slot (slot k stands at x = k) and the value of its cap (the top of the bar or of its whisker). */
export interface BarCap {
  lo: number;
  hi: number;
  top: number;
  /** Points a value written over the cap takes (its gap, its text and the "n=" caption under it): a letter clears the cap by that much more. */
  rise?: number;
}

/** What a value written on series `si`'s bars takes over the cap, points (0: none). The caption is the plot's own, 10 pt. */
function valueRise(d: Extract<StatDrawData, { mode: "bar" }>, si: number, m: ReturnType<typeof drawMarks>): number {
  const look = m.seriesLooks?.[d.data.seriesLabels[si] ?? ""];
  if (!look?.barValue) return 0;
  return GAP_PT + (look.barValueSize ?? DEFAULT_VALUE_PT) + (d.showN !== false && !d.stacked ? 10 : 0);
}

/** An imported horizontal line (Origin's "Stage 1 / Stage 2" brackets) is an obstacle for the text standing over it, as a cap is. */
function lineCaps(shapes: readonly Shape[]): BarCap[] {
  const out: BarCap[] = [];
  for (const s of shapes) {
    if (!s.id.startsWith(FIGURE_MARK_ID) || (s.kind !== "line" && s.kind !== "arrow") || s.anchor === "page" || Math.abs(s.y1 - s.y2) > 1e-9 * Math.max(1, Math.abs(s.y1))) continue;
    if ([s.x1, s.x2, s.y1, s.y2].every(Number.isFinite)) out.push({ lo: Math.min(s.x1, s.x2), hi: Math.max(s.x1, s.x2), top: Math.max(s.y1, s.y2) });
  }
  return out;
}

/** The bars of a bar chart, in slot units; none for any other plot. */
export function barCaps(d: StatDrawData | null, shapes: readonly Shape[] = []): BarCap[] {
  if (!d || (d.mode !== "bar" && d.mode !== "box" && d.mode !== "violin")) return [];
  if (d.mode !== "bar") return [...boxCaps(d), ...lineCaps(shapes)];
  const m = drawMarks(d);
  const rule = barRule(m);
  const nSeries = Math.max(1, d.data.seriesLabels.length);
  const out: BarCap[] = [];
  d.data.groups.forEach((g, gi) => {
    const slot = gi + 1;
    if (d.stacked) {
      const last = g.series[g.series.length - 1];
      const total = stackedTotal(g.series);
      const half = last ? barErrorHalf(d, last, m) : NaN;
      const top = Math.max(total, Number.isFinite(half) ? total + half : total);
      const rise = valueRise(d, d.data.seriesLabels.length - 1, m);
      if (Number.isFinite(top)) out.push({ lo: slot - rule.cluster / 2, hi: slot + rule.cluster / 2, top, ...(rise ? { rise } : {}) });
      return;
    }
    const boxes = barGeometry(nSeries, false, rule);
    const share = rule.cluster / nSeries;
    g.series.forEach((s, si) => {
      const half = barErrorHalf(d, s, m);
      const top = Math.max(s.mean, Number.isFinite(half) ? s.mean + half : s.mean);
      const at = slot + (boxes[si]?.offset ?? 0);
      const rise = valueRise(d, si, m);
      if (Number.isFinite(top)) out.push({ lo: at - share / 2, hi: at + share / 2, top, ...(rise ? { rise } : {}) });
    });
  });
  out.push(...lineCaps(shapes));
  return out;
}

type LetterLike = Pick<Annotation, "id" | "x" | "y" | "text" | "corner" | "anchor" | "look">;

/** The cap an imported letter stands over: the cap of the bar whose share of its slot holds the note's anchor, when the note's anchor is at or
 *  above it (Origin put it over the cap). Null for every other note: a page-anchored one, a title, a text of any length, a turned one. */
export function capOver(a: LetterLike, caps: readonly BarCap[]): number | null {
  return barOver(a, caps)?.top ?? null;
}

/** The bar a letter stands over (see `capOver`). */
export function barOver(a: LetterLike, caps: readonly BarCap[]): BarCap | null {
  if (!a.id.startsWith(FIGURE_NOTE_ID) || a.anchor === "page" || a.corner !== true || a.look?.rot) return null;
  const text = a.text.trim();
  if (!text || text.length > MAX_LETTER_CHARS || /[\r\n]/.test(text) || !Number.isFinite(a.x) || !Number.isFinite(a.y)) return null;
  // the highest thing under the letter: it must clear that one (a line over a bar, a bar under a line)
  return caps.filter((c) => a.x >= c.lo && a.x <= c.hi && a.y >= c.top).reduce<BarCap | null>((best, c) => (!best || c.top > best.top ? c : best), null);
}

/** What a letter must clear on its way up: the lines (bracket, other caps) over the same x above the bar it stands on. */
export function linesOver(a: Pick<Annotation, "x">, caps: readonly BarCap[], bar: BarCap): number[] {
  return caps.filter((c) => c !== bar && a.x >= c.lo && a.x <= c.hi && c.top > bar.top).map((c) => c.top);
}

/** The map of the plot the note stands on (`NoteFrame`'s y). */
interface YMap {
  yPx: (v: number) => number;
  yVal: (px: number) => number;
}

/** The data y of each letter after the lift, in the order given, and how far the highest box rises above the frame's top edge (px, 0 when none does:
 *  the layout then makes the top margin that much taller). `at` is the letter's bar (letters over one bar are lifted as a stack), `others` the value of
 *  every line it must clear, `top` the value at the frame's top edge. The screen's unit is px, the gap CAP_GAP_PT at 4/3 px a point. */
export function liftLetters(frame: YMap, items: readonly { y: number; bar: BarCap; sizePx: number; others: readonly number[] }[], top: number): { ys: number[]; rise: number } {
  const ys = items.map((i) => i.y);
  const groups = new Map<BarCap, number[]>();
  items.forEach((it, i) => groups.set(it.bar, [...(groups.get(it.bar) ?? []), i]));
  const ceiling = -frame.yPx(top);
  let rise = 0;
  for (const [bar, idx] of groups) {
    const tops = idx.map((i) => -frame.yPx(items[i]!.y)); // px with y up
    const lines = [...new Set(idx.flatMap((i) => items[i]!.others)), top].map((v) => -frame.yPx(v));
    const to = liftedStack(tops, -frame.yPx(bar.top) + ((bar.rise ?? 0) * 4) / 3, idx.map((i) => items[i]!.sizePx), (CAP_GAP_PT * 4) / 3, lines);
    idx.forEach((i, k) => { if (to[k]! > tops[k]!) ys[i] = frame.yVal(-to[k]!); rise = Math.max(rise, to[k]! - ceiling); });
  }
  return { ys, rise };
}
