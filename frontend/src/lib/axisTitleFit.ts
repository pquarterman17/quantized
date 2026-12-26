// An axis title longer than its axis: wrapped at its natural breaks (", ", "; ", then spaces) into up to 3 lines (`MAX_LINES` of the export's `calc/figure_title_fit.py`), each no longer than the
// axis, and only then set smaller (90, 80, 70 %); a title whose size the user set is wrapped, never shrunk. The words are never dropped or
// changed. The export does the same (`calc/figure_title_fit.py`; the break rule is pinned by `tests/fixtures/wire/title_wrap.json`).
// uPlot draws one line of a title, so the plan keeps ONE line as the axis' own label, grows the title's band by the other lines and
// `drawExtraTitleLines` (a `draw` hook) paints them. A title that fits is not touched at all.
import type uPlot from "uplot";

import { ellipsize } from "./panelBandScale";
import { plotRatio } from "./plotRatio";

export const MAX_TITLE_LINES = 3;
export const TITLE_SCALES = [1, 0.9, 0.8, 0.7] as const;
const LINE_EM = 1.25;

type Measure = (s: string) => number;

function greedy(units: string[], glue: string, width: number, measure: Measure): string[] {
  const lines: string[] = [];
  let cur = "";
  for (const u of units) {
    const trial = cur ? `${cur}${glue}${u}` : u;
    if (cur && measure(trial) > width) {
      lines.push(cur);
      cur = u;
    } else cur = trial;
  }
  lines.push(cur);
  return lines;
}

/** `text` broken into lines no wider than `width`: at its ", " / "; " breaks when every part fits, else at its spaces (the export's rule). */
export function wrapTitle(text: string, width: number, measure: Measure): string[] {
  if (text.includes("$") || text.includes("\n")) return [text];
  for (const sep of [", ", "; "]) {
    const parts = text.split(sep);
    if (parts.length > 1 && parts.every((p) => measure(p) <= width)) {
      return greedy([...parts.slice(0, -1).map((p) => p + sep.trimEnd()), parts[parts.length - 1]], " ", width, measure);
    }
  }
  return greedy(text.split(" "), " ", width, measure);
}

export interface TitlePlan { lines: string[]; scale: number }

/** The plan for a title of `room` px, or null when it fits as it is. `measure` reads a line at the title's own size. */
export function planTitle(text: string, room: number, measure: Measure, sized: boolean): TitlePlan | null {
  const total = measure(text);
  if (total <= room || room <= 0) return null;
  let best: TitlePlan | null = null;
  for (const scale of sized ? [1] : TITLE_SCALES) {
    const m: Measure = (s) => measure(s) * scale;
    const tried = new Set<string>();
    const widths = [room, ...[2, 3].map((n) => Math.max((total * scale / n) * 1.08, 1))];
    for (const w of widths) {
      const lines = wrapTitle(text, w, m);
      const key = lines.join("\n");
      if (tried.has(key)) continue;
      tried.add(key);
      best = { lines, scale };
      if (lines.length <= MAX_TITLE_LINES && lines.every((l) => m(l) <= room)) return best;
    }
  }
  return best && squeezeToRoom(best, room, measure, sized);
}

/** Smallest fraction of its size a title shrinks to before a word is broken. */
export const FLOOR_SCALE = 0.55;

/** A plan with a line still wider than `room` (a single word longer than a narrow tile's axis): smaller, to `FLOOR_SCALE`, (never a title whose size the user set), and
 *  only then the word is broken across lines. A title is never left to run past the axis and be clipped by the frame. */
function squeezeToRoom(plan: TitlePlan, room: number, measure: Measure, sized: boolean): TitlePlan {
  const widest = (p: TitlePlan): number => Math.max(...p.lines.map((l) => measure(l) * p.scale));
  if (widest(plan) <= room) return plan;
  const scale = sized ? plan.scale : Math.max(FLOOR_SCALE, Math.min(plan.scale, (plan.scale * room) / widest(plan)));
  const m: Measure = (s) => measure(s) * scale;
  const lines = plan.lines.flatMap((line) => {
    const out: string[] = [];
    let cur = "";
    for (const ch of line) {
      if (cur && m(cur + ch) > room) {
        out.push(cur);
        cur = "";
      }
      cur += ch;
    }
    return [...out, cur];
  });
  return { lines, scale };
}

/** `_qzWhole`: the title before the 60-character cut of `clipAxisTitle`; `_qzFull`: the title as planned (before wrapping). */
interface Planned { _qzLines?: string[]; _qzFull?: string; _qzRoom?: number; _qzWhole?: string }
let probe: CanvasRenderingContext2D | null | undefined;
const measurer = (): CanvasRenderingContext2D | null => {
  if (probe === undefined) {
    try { probe = typeof document === "undefined" ? null : document.createElement("canvas").getContext("2d"); } catch { probe = null; }
  }
  return probe;
};

let override: ((font: string, text: string) => number) | null | undefined;
/** Test seam: replace the canvas measurer (`null` = no canvas at all, `undefined` = the real one). */
export function setTitleMeasurer(m: ((font: string, text: string) => number) | null | undefined): void { override = m; }

/** The width of `text` in `font` (a CSS font string), px, from the canvas the title fitter measures with; null where there is no canvas (jsdom). */
export function titleWidth(text: string, font: string): number | null {
  if (override !== undefined) return override ? override(font, text) : null;
  const ctx = measurer();
  if (!ctx) return null;
  ctx.font = font;
  const w = ctx.measureText(text).width;
  return Number.isFinite(w) && w > 0 ? w : null;
}

/** The real average glyph width of `text` as a fraction of the font size (what `GLYPH_EM` only estimates), or undefined when it cannot be measured. */
export function titleEm(text: string | undefined, font: unknown): number | undefined {
  const px = Number(/([\d.]+)px/.exec(String(font ?? ""))?.[1]);
  if (!text || !px) return undefined;
  const w = titleWidth(text, String(font));
  return w === null ? undefined : w / (text.length * px);
}

/** The px an axis takes beside the plot: its tick band (uPlot's 50 when a function decides) and its title. */
const band = (a: uPlot.Axis | undefined): number =>
  !a || a.show === false ? 0 : (typeof a.size === "number" ? a.size : 50) + (a.label ? (a.labelSize ?? 30) : 0);

/** The longest title that stays on the canvas when it is centred on the plot: upright on a canvas `length` px high, or
 *  (`flat`) lying on one `length` px wide. */
export function centredRoom(axes: uPlot.Axis[], length: number, flat = false): number {
  const on = (side: number): number => axes.reduce((n, a, i) => (Number(a.side ?? (i ? 3 : 2)) === side ? n + band(a) : n), 0);
  const centre = ((flat ? on(3) : Math.max(on(0), 17)) + length - on(flat ? 1 : 2)) / 2; // 17: uPlot's own top margin
  return 2 * Math.min(centre, length - centre) - 8;
}

/** Before uPlot lays out: wrap / shrink the first three axes' plain titles (x, y, y2) that are longer than the plot is wide or high.
 *  `sized` says per axis whether the user set the title's size. */
export function planAxisTitles(axes: uPlot.Axis[], width: number, height: number, sized: (boolean | undefined)[], titleRooms?: readonly [number, number]): void {
  const ctx = measurer();
  if (!ctx) return;
  // the plot's own length: the page minus the bands around it (a compact panel of a page has narrow ones)
  const bands = (across: boolean): number => axes.reduce((n, a, i) => ((a.side ?? (i ? 3 : 2)) % 2 === (across ? 1 : 0) ? n + band(a) : n), 10);
  // a framed page builds a panel at its PLOT area's size and then grows the canvas by its bands: the title runs along the plot, so that is its room
  const rooms = titleRooms ? [titleRooms[0], titleRooms[1]] : [width - bands(true), height - bands(false)];
  axes.slice(0, 3).forEach((axis, i) => {
    let label = axis.label;
    const font = typeof axis.labelFont === "string" ? axis.labelFont : "";
    const px = Number(/([\d.]+)px/.exec(font)?.[1]);
    if (typeof label !== "string" || !label || !px) return;
    const side: number = axis.side ?? (i === 0 ? 2 : 3); // the side it stands on: a turned plot's X is at the left
    const upright = side % 2 === 1;
    // (the upright top X axis keeps the height as its room, as it always had)
    let room = rooms[upright || (side === 0 && axis.scale === "x") ? 1 : 0];
    // a turned plot made low by its Y axes: X's title may run past the plot, not off the canvas
    if (i === 0 && upright && !titleRooms && room < height / 2) room = Math.max(room, centredRoom(axes, height));
    (axis as Planned)._qzRoom = room;
    ctx.font = font;
    const measure = (s: string) => ctx.measureText(s).width;
    // a title cut at 60 characters is written whole where two lines of this axis hold it (as the export writes it)
    const whole = (axis as Planned)._qzWhole;
    if (whole && whole !== label && fitsTwoLines(whole, room, measure, !!sized[i])) label = axis.label = whole;
    (axis as Planned)._qzFull = label;
    let plan = planTitle(label, room, measure, !!sized[i]);
    if (!plan) return;
    // a Y title of a panel under 80 px that would need more than two lines stays ONE line at 70 %, shortened with an ellipsis
    if (upright && height < 80 && plan.lines.length > 2 && !sized[i] && !label.includes("$")) {
      let n = label.length;
      while (n > 3 && measure(ellipsize(label, n)) * 0.7 > room) n--;
      plan = { lines: [ellipsize(label, n)], scale: 0.7 };
    }
    const lines = plan.lines;
    if (plan.scale < 1) axis.labelFont = font.replace(/([\d.]+)px/, `${Math.max(5, Math.floor(px * plan.scale))}px`);
    // the line nearest the ticks is uPlot's; the rest stand further out (below the plot the first line is the nearest, on the other sides the last)
    const inner = side === 2 ? lines[0] : lines[lines.length - 1];
    axis.label = inner;
    if (lines.length > 1) {
      (axis as Planned)._qzLines = side === 2 ? lines.slice(1) : lines.slice(0, -1).reverse();
      axis.labelSize = (axis.labelSize ?? 30) + Math.ceil((lines.length - 1) * Math.max(5, Math.floor(px * plan.scale)) * LINE_EM);
    }
  });
}

function fitsTwoLines(text: string, room: number, measure: Measure, sized: boolean): boolean {
  const plan = planTitle(text, room, measure, sized);
  if (!plan) return room > 0;
  return plan.lines.length <= 2 && plan.scale >= TITLE_SCALES[TITLE_SCALES.length - 1] && plan.lines.every((l) => measure(l) * plan.scale <= room);
}

/** The whole title of the axis whose title band holds the canvas point (`x`, `y`, CSS px), or "". */
export function titleAt(u: uPlot, x: number, y: number): string {
  const pr = plotRatio(u);
  const [left, top, width, height] = [u.bbox.left / pr, u.bbox.top / pr, u.bbox.width / pr, u.bbox.height / pr];
  for (const [i, axis] of u.axes.entries()) {
    const a = axis as uPlot.Axis & Planned & { _lpos?: number; _show?: boolean };
    const text = a._qzWhole || a._qzFull || (typeof a.label === "string" ? a.label.trim() : "");
    if (a.show === false || a._show === false || !text || a._lpos === undefined) continue;
    const side: number = a.side ?? (i === 0 ? 2 : 3), low = side === 0 || side === 3;
    const px = Number(/([\d.]+)px/.exec(String((a.labelFont as unknown as [string])?.[0] ?? a.labelFont))?.[1] ?? 14) / pr;
    const deep = px * (1 + LINE_EM * (a._qzLines?.length ?? 0)), base = a._lpos + (a.labelGap ?? 0) * (low ? -1 : 1), at = low ? base - deep : base;
    const [along, across] = side % 2 ? [y, x] : [x, y];
    const [from, long] = side % 2 ? [top, height] : [left, width];
    if (along >= from && along <= from + long && across >= at - 2 && across <= at + deep + 2) return text;
  }
  return "";
}

const hovered = new WeakSet<uPlot>();
/** The whole text of an axis title as a tooltip while the pointer is on it (a title can be wrapped or cut). */
function titleTips(u: uPlot): void {
  const root = u.root, canvas = u.ctx.canvas;
  if (hovered.has(u) || !root?.addEventListener) return;
  hovered.add(u);
  let ours = "";
  root.addEventListener("mousemove", (e) => {
    const r = canvas.getBoundingClientRect();
    const text = titleAt(u, e.clientX - r.left, e.clientY - r.top);
    if (text) root.title = ours = text;
    else if (ours && root.title === ours) root.removeAttribute("title");
  });
}

/** `draw` hook: the lines of a wrapped title beyond the first, outward from uPlot's own line. */
export function drawExtraTitleLines(u: uPlot): void {
  titleTips(u);
  const pr = plotRatio(u);
  for (const a of u.axes) {
    const extra = (a as Planned)._qzLines;
    const lf = a.labelFont as unknown as [string, number] | undefined;
    const lpos = (a as { _lpos?: number })._lpos;
    if (!extra || !Array.isArray(lf) || lpos === undefined) continue;
    const side: number = a.side ?? 2;
    const step = (lf[1] || 12 * pr) * LINE_EM; // lf[1] is already in device px
    const ctx = u.ctx;
    const stroke = typeof a.stroke === "function" ? String(a.stroke(u, 0)) : String(a.stroke ?? "#000");
    ctx.save();
    ctx.font = lf[0];
    ctx.fillStyle = stroke;
    ctx.textAlign = "center";
    ctx.textBaseline = side === 2 ? "top" : "bottom";
    const base = Math.round((lpos + (a.labelGap ?? 0) * (side === 0 || side === 3 ? -1 : 1)) * pr);
    extra.forEach((text, k) => {
      const off = (k + 1) * step * (side === 0 || side === 3 ? -1 : 1);
      if (side % 2 === 1) {
        ctx.save();
        ctx.translate(base + off, Math.round(u.bbox.top + u.bbox.height / 2));
        ctx.rotate((side === 3 ? -Math.PI : Math.PI) / 2);
        ctx.fillText(text, 0, 0);
        ctx.restore();
      } else ctx.fillText(text, Math.round(u.bbox.left + u.bbox.width / 2), base + off);
    });
    ctx.restore();
  }
}
