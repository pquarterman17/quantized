// Tick numbers a big symbol reaches: the canvas half of `calc/figure_edge_symbols.py`. A symbol centred on the frame is drawn
// whole (as Origin and the export draw it), so a 32 px symbol at an axis end can lie over the end numbers. The export keeps the
// numbers readable (it moves them outward, or outlines them in the paper colour); the canvas redraws the reached numbers over
// the symbol with that outline. Only a number a symbol really covers is touched: a plot with none draws exactly as before.
// Lazy with the other marks (`marksImpl`).

import type uPlot from "uplot";

import { keyPalette } from "./plotKeyPalette";
import { HALO_MIN_PX } from "./marksLoader";
import type { SeriesStyle } from "./seriesStyleTypes";
import { textSymbolRows, textSymbolSpec } from "./uplotTextSymbols";

type Held = uPlot.Axis & { _splits?: number[]; _values?: (string | number | null)[] };
interface Box { x0: number; y0: number; x1: number; y1: number }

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
  const pr = devicePixelRatio || 1;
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
      const px = u.valToPos(x, "x", true);
      const py = u.valToPos(y, scaleKey, true);
      if (!Number.isFinite(px) || !Number.isFinite(py)) continue;
      if (px < left - 0.5 || px > left + width + 0.5 || py < top - 0.5 || py > top + height + 0.5) continue;
      if (px - hw < left && px + hw > left + width && py - hh < top && py + hh > top + height) continue;
      if (px - hw >= left && px + hw <= left + width && py - hh >= top && py + hh <= top + height) continue; // inside the frame: no number is near
      out.push({ x0: px - hw, y0: py - hh, x1: px + hw, y1: py + hh });
    }
  }
  return out;
}

/** The plugin, or none while no series has a symbol big enough (or a text symbol) to reach a number. */
export function tickHaloPlugins(styles: readonly (SeriesStyle | undefined)[] | undefined): uPlot.Plugin[] {
  const texts = new Map<number, ReturnType<typeof textSymbolSpec>>();
  styles?.forEach((st, i) => { const spec = textSymbolSpec(st); if (spec) texts.set(i + 1, spec); });
  if (!texts.size && !styles?.some((s) => (s?.markerSize ?? 0) >= HALO_MIN_PX)) return [];
  return [{ hooks: { draw: (u: uPlot) => paintHalos(u, texts) } }];
}

function paintHalos(u: uPlot, texts: Map<number, ReturnType<typeof textSymbolSpec>>): void {
  const syms = reaching(u, texts);
  if (!syms.length) return;
  const { ctx } = u;
  const pr = devicePixelRatio || 1;
  const { left, top, width, height } = u.bbox;
  const { bg, ink } = keyPalette(u);
  ctx.save();
  ctx.lineJoin = "round";
  u.axes.forEach((axis, idx) => {
    const a = axis as Held;
    if (axis.show === false || !a._splits || !a._values) return;
    const font = fontOf(axis);
    const px = Number(/([\d.]+)px/.exec(font)?.[1] ?? 12);
    const shift = ((axis.ticks?.show === false ? 0 : axis.ticks?.size ?? 10) + (axis.gap ?? 5)) * pr;
    const side = (axis.side ?? (idx === 0 ? 2 : 3)) as number; // 0 top, 1 right, 2 bottom, 3 left
    const key = axis.scale ?? (idx === 0 ? "x" : "y");
    const stroke = axis.stroke as unknown;
    const colour = typeof stroke === "function" ? String((stroke as (u: uPlot, i: number) => unknown)(u, idx)) : String(stroke ?? ink);
    ctx.font = font;
    ctx.textAlign = side === 3 ? "right" : side === 1 ? "left" : "center";
    ctx.textBaseline = side === 2 ? "top" : side === 0 ? "bottom" : "middle";
    a._splits.forEach((v, j) => {
      const text = a._values![j];
      if (text == null || text === "" || v == null) return;
      const p = u.valToPos(v, key, true);
      if (!Number.isFinite(p)) return;
      const horizontal = side === 0 || side === 2;
      if (p < (horizontal ? left : top) - 1 || p > (horizontal ? left + width : top + height) + 1) return;
      const w = ctx.measureText(String(text)).width;
      const x = horizontal ? p : side === 3 ? left - shift : left + width + shift;
      const y = horizontal ? (side === 2 ? top + height + shift : top - shift) : p;
      const x0 = side === 3 ? x - w : horizontal ? x - w / 2 : x;
      const y0 = side === 2 ? y : side === 0 ? y - px * pr : y - (px * pr) / 2;
      const box: Box = { x0, y0, x1: x0 + w, y1: y0 + px * pr };
      if (!syms.some((s) => hit(s, box))) return;
      ctx.lineWidth = OUTLINE_PX * 2 * pr;
      ctx.strokeStyle = bg;
      ctx.strokeText(String(text), x, y);
      ctx.fillStyle = colour;
      ctx.fillText(String(text), x, y);
    });
  });
  ctx.restore();
}
