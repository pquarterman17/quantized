// Tick numbers a big symbol reaches: the canvas half of `calc/figure_edge_symbols.py`. A symbol centred on the frame is drawn
// whole (as Origin and the export draw it), so a 32 px symbol at an axis end can lie over the end numbers. The export keeps the
// numbers readable (it moves them outward, or outlines them in the paper colour). The canvas follows the same rule: the numbers
// of an axis a symbol reaches move outward by what clears the symbol when that is at most `MAX_MOVE_PX` (the export's 8 pt),
// else the reached numbers are redrawn over the symbol with the outline. Only a number a symbol really covers is touched:
// a plot with none draws exactly as before.
// Lazy with the other marks (`marksImpl`).

import type uPlot from "uplot";

import { keyPalette } from "./plotKeyPalette";
import { HALO_MIN_PX } from "./marksLoader";
import type { SeriesStyle } from "./seriesStyleTypes";
import { textSymbolRows, textSymbolSpec } from "./uplotTextSymbols";
import { plotRatio } from "./plotRatio";
import { turnedPlot } from "./uplotPointer";

type Held = uPlot.Axis & { _splits?: number[]; _values?: (string | number | null)[] };
interface Box { x0: number; y0: number; x1: number; y1: number }

/** Key of the list of a plugin's hooks that paint nothing. */
export const NO_PAINT_HOOKS = "qzNoPaintHooks";

/** The most a number moves outward for a symbol, css px: the export's `MAX_MOVE_PT` (8 pt). Beyond it the number is outlined. */
export const MAX_MOVE_PX = (8 * 96) / 72;
/** Clear space kept between a symbol and a moved number, css px: the export's `_GAP_PT` (1.5 pt). */
export const MOVE_GAP_PX = (1.5 * 96) / 72;

/** The outline's half width, css px (the export's 2.5 pt outline over a 7 pt number, scaled to the canvas). */
const OUTLINE_PX = 1.75;

const hit = (a: Box, b: Box): boolean => a.x0 < b.x1 && b.x0 < a.x1 && a.y0 < b.y1 && b.y0 < a.y1;

function fontOf(axis: uPlot.Axis): string {
  const f = axis.font as unknown;
  return Array.isArray(f) ? String(f[0]) : typeof f === "string" ? f : "12px sans-serif";
}

/** The boxes (device px) of the symbols that reach beyond the frame, from the series' own point sizes and text symbols. */
function reaching(u: uPlot, texts: Map<number, ReturnType<typeof textSymbolSpec>>): Box[] {
  const { left, top, width, height } = u.bbox;
  const pr = plotRatio(u);
  const xs = u.data[0] as readonly (number | null | undefined)[];
  const out: Box[] = [];
  for (let col = 1; col < u.series.length; col++) {
    const s = u.series[col];
    const ys = u.data[col] as readonly (number | null | undefined)[] | undefined;
    if (!s || s.show === false || !ys) continue;
    const spec = texts.get(col);
    const size = spec ? 0 : s.points?.show === false ? 0 : Number(s.points?.size ?? 0);
    if (!spec && !(size >= HALO_MIN_PX)) continue;
    const scaleKey = s.scale ?? "y";
    const rows = spec ? textSymbolRows(xs, ys, spec.every) : xs.map((_, i) => i);
    for (const i of rows) {
      const x = xs[i];
      const y = ys[i];
      if (x == null || y == null) continue;
      const t = spec ? (spec.texts ? spec.texts[i] : spec.text) : "x";
      if (!t) continue;
      const hh = spec ? ((spec.pt * 96) / 72 / 2) * pr : (size / 2) * pr;
      const hw = spec ? Math.max(hh, ((t.length * (spec.pt * 96)) / 72 * 0.3) * pr) : hh;
      const along = u.valToPos(x, "x", true);
      const across = u.valToPos(y, scaleKey, true);
      const [px, py] = turnedPlot(u) ? [across, along] : [along, across];
      if (!Number.isFinite(px) || !Number.isFinite(py)) continue;
      if (px < left - 0.5 || px > left + width + 0.5 || py < top - 0.5 || py > top + height + 0.5) continue;
      if (px - hw < left && px + hw > left + width && py - hh < top && py + hh > top + height) continue;
      if (px - hw >= left && px + hw <= left + width && py - hh >= top && py + hh <= top + height) continue; // inside the frame: no number is near
      out.push({ x0: px - hw, y0: py - hh, x1: px + hw, y1: py + hh });
    }
  }
  return out;
}

/** One number of an axis as drawn at `gap` css px: its text, where it is drawn and its box (device px). */
interface Num { text: string; x: number; y: number; box: Box }
interface Numbers { side: number; key: string; colour: string; font: string; px: number; shift: number; nums: Num[] }

/** The numbers of axis `idx` as uPlot draws them when its gap is `gap` css px, or null for an axis with none. */
function numbersOf(u: uPlot, axis: uPlot.Axis, idx: number, gap: number, ink: string): Numbers | null {
  const a = axis as Held;
  if (axis.show === false || !a._splits || !a._values) return null;
  const { ctx } = u;
  const { left, top, width, height } = u.bbox;
  const pr = plotRatio(u);
  const font = fontOf(axis);
  const px = Number(/([\d.]+)px/.exec(font)?.[1] ?? 12);
  const shift = ((axis.ticks?.show === false ? 0 : axis.ticks?.size ?? 10) + gap) * pr;
  const side = (axis.side ?? (idx === 0 ? 2 : 3)) as number; // 0 top, 1 right, 2 bottom, 3 left
  const key = axis.scale ?? (idx === 0 ? "x" : "y");
  const stroke = axis.stroke as unknown;
  const colour = typeof stroke === "function" ? String((stroke as (u: uPlot, i: number) => unknown)(u, idx)) : String(stroke ?? ink);
  const horizontal = side === 0 || side === 2;
  ctx.font = font;
  const nums: Num[] = [];
  a._splits.forEach((v, j) => {
    const text = a._values![j];
    if (text == null || text === "" || v == null) return;
    const p = u.valToPos(v, key, true);
    if (!Number.isFinite(p)) return;
    if (p < (horizontal ? left : top) - 1 || p > (horizontal ? left + width : top + height) + 1) return;
    const w = ctx.measureText(String(text)).width;
    const x = horizontal ? p : side === 3 ? left - shift : left + width + shift;
    const y = horizontal ? (side === 2 ? top + height + shift : top - shift) : p;
    const x0 = side === 3 ? x - w : horizontal ? x - w / 2 : x;
    const y0 = side === 2 ? y : side === 0 ? y - px * pr : y - (px * pr) / 2;
    nums.push({ text: String(text), x, y, box: { x0, y0, x1: x0 + w, y1: y0 + px * pr } });
  });
  return { side, key, colour, font, px, shift, nums };
}

/** How far a symbol reaches out of the frame on `side`, device px. */
function reachOf(s: Box, side: number, u: uPlot): number {
  const { left, top, width, height } = u.bbox;
  return side === 3 ? left - s.x0 : side === 1 ? s.x1 - (left + width) : side === 0 ? top - s.y0 : s.y1 - (top + height);
}

/** What the plugin changed for one draw: the gaps it moved, to give back. */
const moved = new WeakMap<uPlot, { axis: uPlot.Axis; gap: number }[]>();
/** The title gaps raised with the numbers' gap, given back before the next draw. A title painted after this plugin's `draw` hook
 *  (the rich title) must still read the raised gap, so they are not restored with the numbers' gap. */
const titleMoved = new WeakMap<uPlot, { axis: uPlot.Axis; labelGap: number }[]>();

function giveBackTitles(u: uPlot): void {
  const held = titleMoved.get(u);
  if (!held) return;
  for (const t of held) t.axis.labelGap = t.labelGap;
  titleMoved.delete(u);
}

/** The extra gap (css px) that clears the numbers of an axis of the symbols `syms` reach, the export's rule
 *  (`calc/figure_edge_symbols._clear_numbers`): null when no number is reached; above `MAX_MOVE_PX` the numbers are outlined, not moved. */
function extraGap(u: uPlot, n: Numbers, syms: readonly Box[]): number | null {
  const pr = plotRatio(u);
  let need = 0;
  for (const s of syms) if (n.nums.some((m) => hit(s, m.box))) need = Math.max(need, reachOf(s, n.side, u));
  return need > 0 ? need / pr + MOVE_GAP_PX - n.shift / pr : null;
}

/** Before the axes are drawn: push the numbers a symbol reaches outward (the axes' own gap, read at draw time). */
function moveNumbers(u: uPlot, texts: Map<number, ReturnType<typeof textSymbolSpec>>): void {
  giveBackTitles(u);
  const syms = reaching(u, texts);
  if (!syms.length) return;
  const { ink } = keyPalette(u);
  const done: { axis: uPlot.Axis; gap: number }[] = [];
  const titles: { axis: uPlot.Axis; labelGap: number }[] = [];
  u.axes.forEach((axis, idx) => {
    const n = numbersOf(u, axis, idx, axis.gap ?? 5, ink);
    const extra = n && extraGap(u, n, syms);
    if (extra == null || extra <= 0 || extra > MAX_MOVE_PX) return;
    done.push({ axis, gap: axis.gap ?? 5 });
    axis.gap = (axis.gap ?? 5) + extra;
    if (axis.label != null) { // the title goes out by what its numbers did (the export's title stacks on its numbers)
      titles.push({ axis, labelGap: axis.labelGap ?? 0 });
      axis.labelGap = (axis.labelGap ?? 0) + extra;
    }
  });
  if (done.length) moved.set(u, done);
  if (titles.length) titleMoved.set(u, titles);
}

/** The plugin, or none while no series has a symbol big enough (or a text symbol) to reach a number. */
export function tickHaloPlugins(styles: readonly (SeriesStyle | undefined)[] | undefined): uPlot.Plugin[] {
  const texts = new Map<number, ReturnType<typeof textSymbolSpec>>();
  styles?.forEach((st, i) => { const spec = textSymbolSpec(st); if (spec) texts.set(i + 1, spec); });
  if (!texts.size && !styles?.some((s) => (s?.markerSize ?? 0) >= HALO_MIN_PX)) return [];
  // `drawClear` only sets an axis gap (it paints nothing): `NO_PAINT_HOOKS` tells the paint-order guard so (paintOrderFixture.test.ts)
  return [Object.assign({ rawPixels: true, hooks: { drawClear: (u: uPlot) => moveNumbers(u, texts), destroy: giveBackTitles, draw: (u: uPlot) => paintHalos(u, texts) } }, { [NO_PAINT_HOOKS]: ["drawClear"] })];
}

function paintHalos(u: uPlot, texts: Map<number, ReturnType<typeof textSymbolSpec>>): void {
  const gaps = moved.get(u);
  if (gaps) {
    for (const g of gaps) g.axis.gap = g.gap; // the numbers are drawn; the layout's own gap again
    moved.delete(u);
  }
  const syms = reaching(u, texts);
  if (!syms.length) return;
  const { ctx } = u;
  const pr = plotRatio(u);
  const { bg, ink } = keyPalette(u);
  ctx.save();
  ctx.lineJoin = "round";
  u.axes.forEach((axis, idx) => {
    if (gaps?.some((g) => g.axis === axis)) return; // moved clear of the symbols: nothing to outline
    const n = numbersOf(u, axis, idx, axis.gap ?? 5, ink);
    if (!n) return;
    ctx.font = n.font;
    ctx.textAlign = n.side === 3 ? "right" : n.side === 1 ? "left" : "center";
    ctx.textBaseline = n.side === 2 ? "top" : n.side === 0 ? "bottom" : "middle";
    for (const m of n.nums) {
      if (!syms.some((s) => hit(s, m.box))) continue;
      ctx.lineWidth = OUTLINE_PX * 2 * pr;
      ctx.strokeStyle = bg;
      ctx.strokeText(m.text, m.x, m.y);
      ctx.fillStyle = n.colour;
      ctx.fillText(m.text, m.x, m.y);
    }
  });
  ctx.restore();
}
