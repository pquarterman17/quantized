// Which group of a categorical statistics plot is under a point (the picks of the hand-bracket tool, plan item 53 S25). Pure: the painters' own
// frame (`statSigHit.sigFrame`) and the draw's group order, so a click never disagrees with what was drawn.
import { groupSlots } from "./statCompareLayout";
import { groupLabels } from "./statHandLayout";
import { isCategorical } from "./statCompareLayout";
import { sigFrame } from "./statSigHit";
import type { StatDrawData } from "./statRender";

/** The group whose slot centre is nearest to `x`, within `reach` of a slot's width, for a point inside the plot rectangle; else null. */
export function groupAt(data: StatDrawData | null, width: number, height: number, x: number, y: number, reach = 0.5): { label: string; slot: number } | null {
  if (!isCategorical(data)) return null;
  const f = sigFrame(data, width, height);
  if (!f || x < f.rect.x || x > f.rect.x + f.rect.w || y < f.rect.y || y > f.rect.y + f.rect.h) return null;
  const slots = groupSlots(data);
  const labels = groupLabels(data);
  const pitch = f.rect.w / (Math.max(0, ...slots) + 1);
  let best: { label: string; slot: number; d: number } | null = null;
  slots.forEach((slot, g) => {
    const d = Math.abs(f.cx(slot) - x);
    if (labels[g] !== undefined && (!best || d < best.d)) best = { label: labels[g], slot, d };
  });
  const b = best as { label: string; slot: number; d: number } | null;
  return b && b.d <= reach * pitch ? { label: b.label, slot: b.slot } : null;
}
