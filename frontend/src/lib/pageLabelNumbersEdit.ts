// Page-label numbering edits only the lazy page text layer calls. Split out of `pageLabelNumbers.ts` to keep them out of the entry chunk.

import { clearOfNumbers, drawn } from "./pageLabelNumbers";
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

/** `clearOfNumbers` for a label's `text` at font size `em` (the box and gap of `panelLayout.clearLabelAt`). */
export const clearLabelOfNumbers = (at: { x: number; y: number }, text: string, em: number, numbers: readonly FrameRect[], avoid: readonly FrameRect[] = []): { x: number; y: number } =>
  clearOfNumbers(at, { w: text.length * em * 0.6, h: em * 1.3 }, em * 0.25, numbers, avoid);
