// Page labels clear every panel's tick numbers. The screen half of `calc/figure_page_label_numbers.py` (one rule, pinned by the
// `numbers` cases of `tests/fixtures/wire/page_labels.json`): a label whose box touches a tick number of ANY panel (its own or a
// neighbour's) moves to the nearest place that touches no tick number and no axis title: over, under, left or right of what it
// touched, `gap` clear, whichever moves it least (ties: up, down, left, right). The export measures the real tick-number boxes; the
// screen measures the ones uPlot has just drawn (`noteNumberBoxes`, from the plot's draw hook) in the page text layer's pixels.

import type uPlot from "uplot";

import type { FrameRect } from "./panelLayout";

const hit = (a: FrameRect, b: FrameRect): boolean => a.left < b.left + b.width && b.left < a.left + a.width && a.top < b.top + b.height && b.top < a.top + a.height;

/** The corner of a `size` box at `at`, moved clear of every box in `numbers` (and kept clear of `avoid`, the axis titles). Any unit, top-left origin. */
export function clearOfNumbers(
  at: { x: number; y: number },
  size: { w: number; h: number },
  gap: number,
  numbers: readonly FrameRect[],
  avoid: readonly FrameRect[] = [],
): { x: number; y: number } {
  const box = (x: number, y: number): FrameRect => ({ left: x, top: y, width: size.w, height: size.h });
  const touched = numbers.filter((n) => hit(box(at.x, at.y), n));
  if (!touched.length) return at;
  const lo = (f: (b: FrameRect) => number) => Math.min(...touched.map(f));
  const hi = (f: (b: FrameRect) => number) => Math.max(...touched.map(f));
  const all = [...numbers, ...avoid];
  const candidates = [
    { x: at.x, y: lo((b) => b.top) - gap - size.h },
    { x: at.x, y: hi((b) => b.top + b.height) + gap },
    { x: lo((b) => b.left) - gap - size.w, y: at.y },
    { x: hi((b) => b.left + b.width) + gap, y: at.y },
  ];
  let best: { x: number; y: number } | null = null;
  let bestMove = Infinity;
  for (const c of candidates) {
    if (all.some((n) => hit(box(c.x, c.y), n))) continue;
    const move = Math.abs(c.x - at.x) + Math.abs(c.y - at.y);
    if (move < bestMove) { best = c; bestMove = move; }
  }
  return best ?? at;
}

/** `clearOfNumbers` for a label's `text` at font size `em` (the box and gap of `panelLayout.clearLabelAt`). */
export const clearLabelOfNumbers = (at: { x: number; y: number }, text: string, em: number, numbers: readonly FrameRect[], avoid: readonly FrameRect[] = []): { x: number; y: number } =>
  clearOfNumbers(at, { w: text.length * em * 0.6, h: em * 1.3 }, em * 0.25, numbers, avoid);

// uPlot draws tick numbers on its canvas: each draw notes their boxes (the canvas's own CSS px) here for the page text layer.
const drawn = new WeakMap<HTMLCanvasElement, FrameRect[]>();

type Held = uPlot.Axis & { _splits?: number[]; _values?: (string | number | null)[] };

/** The boxes of the tick numbers `u` has drawn, in the canvas's CSS px (where a number sits: `ticks.size + gap` off the plot, as uPlot draws it). */
export function numberBoxesOf(u: uPlot): FrameRect[] {
  const pr = devicePixelRatio || 1;
  const left = u.bbox.left / pr;
  const top = u.bbox.top / pr;
  const width = u.bbox.width / pr;
  const height = u.bbox.height / pr;
  const out: FrameRect[] = [];
  u.axes.forEach((axis, idx) => {
    const a = axis as Held;
    if (axis.show === false || !a._splits || !a._values) return;
    const f = axis.font as unknown;
    const font = Array.isArray(f) ? String(f[0]) : typeof f === "string" ? f : "12px sans-serif";
    const px = Number(/([\d.]+)px/.exec(font)?.[1] ?? 12) / pr; // uPlot's axis fonts are in device px
    const off = (axis.ticks?.show === false ? 0 : axis.ticks?.size ?? 10) + (axis.gap ?? 5);
    const side = (axis.side ?? (idx === 0 ? 2 : 3)) as number; // 0 top, 1 right, 2 bottom, 3 left
    const key = axis.scale ?? (idx === 0 ? "x" : "y");
    const horizontal = side === 0 || side === 2;
    u.ctx.font = font;
    a._splits.forEach((v, j) => {
      const text = a._values![j];
      if (text == null || text === "" || v == null) return;
      const p = u.valToPos(v, key, false);
      if (!Number.isFinite(p)) return;
      if (p < -1 || p > (horizontal ? width : height) + 1) return;
      const w = u.ctx.measureText(String(text)).width / pr;
      if (horizontal) out.push({ left: left + p - w / 2, top: side === 2 ? top + height + off : top - off - px, width: w, height: px });
      else out.push({ left: side === 3 ? left - off - w : left + width + off, top: top + p - px / 2, width: w, height: px });
    });
  });
  return out;
}

/** The plot's draw hook: note the tick numbers just drawn. */
export function noteNumberBoxes(u: uPlot): void {
  const canvas = u.ctx?.canvas as unknown;
  if (canvas instanceof HTMLCanvasElement) drawn.set(canvas, numberBoxesOf(u));
}

/** The tick numbers of every plot canvas under `host`, relative to `origin` (the text layer's top-left, client px). */
export function numberBoxes(host: ParentNode, origin: { left: number; top: number }): FrameRect[] {
  const out: FrameRect[] = [];
  for (const canvas of host.querySelectorAll("canvas")) {
    const held = drawn.get(canvas);
    if (!held?.length) continue;
    const r = canvas.getBoundingClientRect();
    for (const b of held) out.push({ left: r.left - origin.left + b.left, top: r.top - origin.top + b.top, width: b.width, height: b.height });
  }
  return out;
}
