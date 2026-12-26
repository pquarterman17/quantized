// Where a panel's own title goes on a page of panels, and the room it is given (F-1614). The export's twin is
// `calc/figure_panel_title.py`, whose docstring states the rule and its reasons; `tests/fixtures/wire/panel_titles.json` pins the two.
// In short: centred over its frame, no wider than it, wrapped at spaces (3 lines); where the band over the frame is too low the frame's top
// edge is lowered (never more than `CAP` of its height, the whole row with it, never a panel the user placed); then smaller (titles of one
// size on Origin's page together), then an ellipsis; none at all over an inset or where another panel lies. CSS px, top-left origin.
import type { PixelRect } from "./panelLayout";

export const CAP = 0.25;
const MAX_LINES = 3;
export const TITLE_LINE = 1.25;
const GAP_EM = 0.35;
export const SCALES = [1, 0.9, 0.8, 0.7];
export const MIN_PX = 8;
const MIN_CHARS = 4;
const PAD = 2;
const ROW_TOL = 0.03;

export interface TitledPanel {
  rect: PixelRect;
  /** The room its own numbers and titles take beside the frame. */
  out: { l: number; t: number; r: number; b: number };
  title: string;
  px: number;
  /** The panel an inset sits in, else -1. */
  parent: number;
  /** Placed by the user: neither it nor its row is moved. */
  held: boolean;
  /** Boxes this title keeps clear of (page labels). */
  avoid: readonly PixelRect[];
  /** Boxes that ride on its frame, from the frame's own corner: the panel's legend above it. The title stands beside one, else over it. */
  riding?: readonly PixelRect[];
}

export interface PlacedTitle {
  lines: string[];
  px: number;
  /** Of the widest line; the lines are centred on each other. */
  left: number;
  top: number;
  width: number;
  /** Shortened: the whole text is in the tooltip. */
  cut: boolean;
}

/** The width of `text` at `px`. */
export type MeasureTitle = (text: string, px: number) => number;

export function wrap(text: string, room: number, px: number, measure: MeasureTitle): string[] {
  const out: string[] = [];
  for (const part of text.split("\n")) {
    let cur = "";
    for (const word of part.split(/\s+/).filter(Boolean)) {
      const trial = cur ? `${cur} ${word}` : word;
      if (cur && measure(trial, px) > room) {
        out.push(cur);
        cur = word;
      } else cur = trial;
    }
    if (cur) out.push(cur);
  }
  return out;
}

export function shorten(line: string, room: number, px: number, measure: MeasureTitle): string {
  let n = line.length;
  while (n > 0 && measure(`${line.slice(0, n).trimEnd()}…`, px) > room) n--;
  return `${line.slice(0, n).trimEnd()}…`;
}

const overlaps = (a0: number, a1: number, b0: number, b1: number): boolean => Math.min(a1, b1) - Math.max(a0, b0) > 1;
const riders = (p: TitledPanel, at: PixelRect): PixelRect[] => (p.riding ?? []).map((b) => ({ ...b, left: at.left + b.left, top: at.top + b.top }));
const right = (r: PixelRect): number => r.left + r.width;
const bottom = (r: PixelRect): number => r.top + r.height;

/** The free height over panel `i`'s own top numbers, with the boxes beside the title; null where another panel lies there. */
function roomOver(ps: readonly TitledPanel[], rects: readonly PixelRect[], i: number, top: number): { free: number; beside: PixelRect[] } | null {
  const me = rects[i];
  const tol = ROW_TOL * me.height;
  let limit = top;
  const beside = [...ps[i].avoid];
  for (let j = 0; j < ps.length; j++) {
    if (j === i) continue;
    const r = rects[j];
    const o = ps[j].out;
    const outer = { left: r.left - o.l, top: r.top, width: r.width + o.l + o.r, height: r.height + o.b };
    if (!overlaps(me.left, right(me), outer.left, right(outer)) || r.top >= me.top - tol) continue;
    if (!overlaps(me.left, right(me), r.left, right(r))) beside.push(outer); // only its numbers reach over this frame
    else if (bottom(r) <= me.top + tol) limit = Math.max(limit, bottom(outer));
    else return null;
  }
  return { free: me.top - ps[i].out.t - limit - PAD, beside };
}

/** The title in a band `high` px high over the frame: beside the boxes in it, else over them, else shortened; null when nothing readable fits. */
function fit(p: TitledPanel, rect: PixelRect, high: number, beside: readonly PixelRect[], pageW: number, measure: MeasureTitle): PlacedTitle | null {
  const aside = fitAt(p, rect, high, beside, pageW, measure);
  if (aside && !aside.cut) return aside;
  const base = rect.top - p.out.t;
  const tops = beside.filter((b) => b.top < base && base < bottom(b) + MAX_LINES * TITLE_LINE * p.px && b.left < right(rect) && right(b) > rect.left).map((b) => b.top);
  const up = base - Math.min(base, ...tops);
  const over = up > 0 && up < high ? fitAt(p, { ...rect, top: rect.top - up, height: 0 }, high - up, beside, pageW, measure) : null;
  return over && (!aside || !over.cut) ? over : aside;
}

/** The title right over `rect`, between the boxes beside it. */
function fitAt(p: TitledPanel, rect: PixelRect, high: number, beside: readonly PixelRect[], pageW: number, measure: MeasureTitle): PlacedTitle | null {
  const base = rect.top - p.out.t;
  let lo = Math.max(rect.left, 0);
  let hi = Math.min(right(rect), pageW);
  const mid = rect.left + rect.width / 2;
  const zone = Math.min(high, MAX_LINES * TITLE_LINE * p.px);
  for (const b of beside) {
    if (bottom(b) <= base - zone || b.top >= base || right(b) <= lo || b.left >= hi) continue;
    if (b.left + b.width / 2 <= mid) lo = Math.max(lo, right(b) + PAD);
    else hi = Math.min(hi, b.left - PAD);
  }
  const room = hi - lo;
  if (room <= 0) return null;
  const placed = (lines: string[], px: number, cut: boolean): PlacedTitle => {
    const width = Math.max(...lines.map((t) => measure(t, px)));
    const left = Math.min(Math.max(mid - width / 2, lo), Math.max(lo, hi - width));
    return { lines, px, left, top: base - GAP_EM * px - lines.length * TITLE_LINE * px, width, cut };
  };
  let px = p.px;
  for (const s of SCALES) {
    px = Math.max(MIN_PX, p.px * s);
    const lines = wrap(p.title, room, px, measure);
    if (lines.length <= MAX_LINES && (lines.length * TITLE_LINE + GAP_EM) * px <= high + 1e-6 && lines.every((t) => measure(t, px) <= room)) return placed(lines, px, false);
  }
  const n = Math.min(MAX_LINES, Math.floor((high / px - GAP_EM) / TITLE_LINE + 1e-6));
  if (n < 1) return null;
  const lines = wrap(p.title, room, px, measure);
  const kept: string[] = [];
  for (const [k, t] of lines.slice(0, n).entries()) {
    const cut = measure(t, px) > room || (k === n - 1 && lines.length > n);
    kept.push(cut ? shorten(t, room, px, measure) : t);
    if (!cut) continue;
    if (kept[k].replace(/…+$/, "").length < MIN_CHARS) return null;
    break; // the text ends at its ellipsis: nothing goes on under a cut word
  }
  return placed(kept, px, true);
}

/** The frames with room made for the titles (`reserve` false: as given) and each panel's placed title. `top` is the page's top edge, `pageW` its width. */
export function panelTitles(panels: readonly TitledPanel[], top: number, pageW: number, measure: MeasureTitle, reserve = true): { rects: PixelRect[]; titles: (PlacedTitle | null)[] } {
  const rects = panels.map((p) => p.rect);
  if (!panels.some((p) => p.title.trim())) return { rects, titles: panels.map(() => null) };
  const ps = panels.map((p) => ({ ...p, avoid: p.avoid.filter((b) => b.top < p.rect.top) })); // a box in the frame moves down with its top
  const tiled = ps.map((_, i) => i).filter((i) => ps[i].parent < 0).sort((a, b) => rects[a].top - rects[b].top);
  const rows: number[][] = [];
  for (const i of tiled) {
    const row = rows[rows.length - 1];
    const head = row && rects[row[0]];
    if (head && rects[i].top - head.top <= ROW_TOL * Math.min(head.height, rects[i].height)) row.push(i);
    else rows.push([i]);
  }
  for (const row of reserve ? rows : []) {
    const covered = (i: number, j: number): boolean => !row.includes(j) && overlaps(rects[i].left, right(rects[i]), rects[j].left, right(rects[j])) && overlaps(rects[i].top, bottom(rects[i]), rects[j].top, bottom(rects[j]));
    if (row.some((i) => ps[i].held || tiled.some((j) => covered(i, j)))) continue;
    let lower = 0;
    for (const i of row) {
      const over = ps[i].title.trim() ? roomOver(ps, rects, i, top) : null;
      const cap = CAP * rects[i].height; // the band as it is with the top edge lowered all the way
      const down = { ...rects[i], top: rects[i].top + cap };
      const got = over && fit(ps[i], down, over.free + cap, [...over.beside, ...riders(ps[i], down)], pageW, measure);
      if (got) lower = Math.max(lower, rects[i].top + cap - ps[i].out.t - got.top - over.free);
    }
    lower = Math.min(lower, CAP * Math.min(...row.map((i) => rects[i].height)));
    if (lower <= 0) continue;
    for (const i of row) {
      const was = rects[i];
      const keep = (was.height - lower) / was.height;
      rects[i] = { ...was, top: was.top + lower, height: was.height - lower };
      ps.forEach((p, k) => { // an inset keeps its place in its parent
        if (p.parent === i) rects[k] = { ...rects[k], top: was.top + lower + (rects[k].top - was.top) * keep, height: rects[k].height * keep };
      });
    }
  }
  const draw = (i: number, px: number): PlacedTitle | null => {
    const over = ps[i].title.trim() && ps[i].parent < 0 ? roomOver(ps, rects, i, top) : null;
    return over && fit({ ...ps[i], px }, rects[i], over.free, [...over.beside, ...riders(ps[i], rects[i])], pageW, measure);
  };
  const titles = ps.map((p, i) => draw(i, p.px));
  const least = new Map<number, number>();
  titles.forEach((t, i) => t && least.set(ps[i].px, Math.min(least.get(ps[i].px) ?? t.px, t.px)));
  return { rects, titles: titles.map((t, i) => (t && t.px > least.get(ps[i].px)! ? draw(i, least.get(ps[i].px)!) : t)) };
}

/** The panels whose legend above the frame takes their title's place (none left, or only a shortened one) where the title alone has one: such a
 *  legend goes inside its frame, where it is still read. */
export function legendsInTheWay(ps: readonly TitledPanel[], titles: readonly (PlacedTitle | null)[], top: number, pageW: number, measure: MeasureTitle): number[] {
  const lost = ps.map((p, i) => !!p.riding?.length && !!p.title.trim() && (!titles[i] || titles[i]!.cut));
  if (!lost.includes(true)) return [];
  const alone = panelTitles(ps.map((p) => ({ ...p, riding: [] })), top, pageW, measure, false).titles;
  return ps.map((_, i) => i).filter((i) => lost[i] && alone[i] && (!titles[i] || !alone[i]!.cut));
}
