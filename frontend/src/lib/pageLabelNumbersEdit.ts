// Page-label numbering edits only the lazy page text layer calls. Split out of `pageLabelNumbers.ts` to keep them out of the entry chunk.

import { drawn } from "./pageLabelNumbers";
import type { FrameRect } from "./panelLayout";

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
