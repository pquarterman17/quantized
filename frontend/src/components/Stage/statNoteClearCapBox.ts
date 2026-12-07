// The caps a letter over a BOX or a VIOLIN stands over, in the slot units of the bar caps (`statNoteClearCap.barCaps`): a box's cap is the higher of its
// whisker end and its outliers, a violin's is the top of its curve. The letter clears it by the same gap, on the screen and in the export.
import { slotPlan } from "./statRenderSlots";
import type { StatDrawData } from "./statRender";
import type { BarCap } from "./statNoteClearCap";

const top = (vs: readonly number[]): number => vs.reduce((m, v) => (Number.isFinite(v) && v > m ? v : m), -Infinity);

/** One cap per drawn box or violin (none for an empty group); slot k stands at x = k + 1. */
export function boxCaps(d: StatDrawData): BarCap[] {
  const items = d.mode === "box" ? d.boxes.map((b) => ({ label: b.label, top: top([b.whishi, ...b.fliers]) })) : d.mode === "violin" ? d.violins.map((v) => ({ label: v.label, top: top(v.x) })) : [];
  const plan = slotPlan(d.mode === "box" || d.mode === "violin" ? d.slots : null, items.map((i) => i.label));
  const n = plan.slots.length;
  const out: BarCap[] = [];
  items.forEach((it, i) => {
    const slot = plan.slots[plan.groupSlot[i] ?? -1];
    if (!slot || !Number.isFinite(it.top)) return;
    const at = slot.cx * n + 0.5;
    const half = slot.halfWidth * n;
    out.push({ lo: at - half, hi: at + half, top: it.top });
  });
  return out;
}
