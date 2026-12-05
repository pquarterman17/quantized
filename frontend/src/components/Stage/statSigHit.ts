// Whether a point of a categorical statistics plot is on one of its significance marks (plan item 53: a double-click there opens the marks'
// look popup). The geometry is the painters' own: the plot rect, the value domain each mode paints with, the slot of each group and the
// laid-out brackets (`statDrawComparisons`), so a double-click never disagrees with what was drawn. Pure, no React.

import { categorySlots } from "../../lib/statstage";
import { axisDomain, valueY } from "./statAxisPaint";
import { barDomain, boxValueDomain, comparisonExtent, drawMarks, stripValueDomain, violinValueDomain } from "./statDrawMarks";
import { plotRect, type StatDrawData } from "./statRender";
import { slotPlan } from "./statRenderSlots";
import { boxDrawn, stripDrawn } from "./statScaleValues";

const NEAR = 5;

/** Where a group's slot stands (fraction of the plot width) and the value -> pixel map of the mode's painter, or null. */
function frame(data: StatDrawData, rect: { x: number; y: number; w: number; h: number }): { cx: (slot: number) => number; vy: (v: number) => number } | null {
  if (data.mode !== "box" && data.mode !== "violin" && data.mode !== "strip" && data.mode !== "bar") return null;
  const m = drawMarks(data);
  if (data.mode === "box") {
    const plan = slotPlan(data.slots, data.boxes.map((b) => b.label));
    const domain = data.view?.y ?? axisDomain("y", boxValueDomain(data.boxes, m, comparisonExtent(data)), boxDrawn(data.boxes, m));
    return { cx: (s) => rect.x + plan.slots[s].cx * rect.w, vy: valueY(rect, domain) };
  }
  if (data.mode === "violin") {
    const plan = slotPlan(data.slots, data.violins.map((v) => v.label));
    return { cx: (s) => rect.x + plan.slots[s].cx * rect.w, vy: valueY(rect, data.view?.y ?? axisDomain("y", violinValueDomain(data, m))) };
  }
  if (data.mode === "strip") {
    const plan = slotPlan(data.slots, data.points.map((g) => g.label));
    return { cx: (s) => rect.x + plan.slots[s].cx * rect.w, vy: valueY(rect, axisDomain("y", stripValueDomain(data), stripDrawn(data, m))) };
  }
  if (data.mode === "bar") {
    const slots = categorySlots(data.data.groups.length);
    return { cx: (s) => rect.x + slots[s].cx * rect.w, vy: valueY(rect, data.view?.y ?? barDomain(data)) };
  }
  return null;
}

function nearSegment(px: number, py: number, x1: number, y1: number, x2: number, y2: number): boolean {
  const [dx, dy] = [x2 - x1, y2 - y1];
  const len2 = dx * dx + dy * dy;
  const t = len2 ? Math.max(0, Math.min(1, ((px - x1) * dx + (py - y1) * dy) / len2)) : 0;
  return Math.hypot(px - (x1 + t * dx), py - (y1 + t * dy)) <= NEAR;
}

/** The mark under `(x, y)` of a `width` x `height` canvas: `{ hand }` a bracket placed by hand (its record's id), `{ bracket }` an automatic one, `{}` a letter, null none. */
export function sigMarkHit(data: StatDrawData | null, width: number, height: number, x: number, y: number): { hand?: string; bracket?: { a: number; b: number; y: number; label: string } } | null {
  const c = data && "comparisons" in data ? data.comparisons : null;
  if (!data || !c || (!c.brackets.length && !c.letters.length)) return null;
  const rect = plotRect(width, height, data);
  const f = frame(data, rect);
  if (!f) return null;
  const plain = rect.t?.legend ?? 11;
  const textHit = (cx: number, base: number, text: string, size?: number | null): boolean => {
    const px = (size ?? c.look?.size) == null ? plain : ((size ?? c.look?.size) as number) * (4 / 3);
    return Math.abs(x - cx) <= (text.length * px * 0.62) / 2 + 2 && y <= base + 2 && y >= base - px - 3;
  };
  for (const b of [...c.brackets].reverse()) { // the one drawn last is the one on top
    const [x1, x2] = [f.cx(b.a), f.cx(b.b)];
    const [yb, yt] = [f.vy(b.y), f.vy(b.y - (b.tick ?? c.tick))];
    if (nearSegment(x, y, x1, yt, x1, yb) || nearSegment(x, y, x1, yb, x2, yb) || nearSegment(x, y, x2, yb, x2, yt) || textHit((x1 + x2) / 2, yb - 1, b.label, b.look?.size)) return b.hand ? { hand: b.hand } : { bracket: b };
  }
  return c.letters.some((l) => textHit(f.cx(l.slot), f.vy(l.y), l.text)) ? {} : null;
}

/** True when `(x, y)` is on a bracket (its line, tips or label) or a letter of the plot. */
export const sigMarkAt = (data: StatDrawData | null, width: number, height: number, x: number, y: number): boolean => sigMarkHit(data, width, height, x, y) !== null;

/** The frame of a categorical draw's painter, for the gestures that stand on its groups: the pixel of a slot and of a value. */
export function sigFrame(data: StatDrawData | null, width: number, height: number): { cx: (slot: number) => number; vy: (v: number) => number; rect: { x: number; y: number; w: number; h: number } } | null {
  if (!data) return null;
  const rect = plotRect(width, height, data);
  const f = frame(data, rect);
  return f ? { ...f, rect } : null;
}
