// What a double-click on a violin, a strip group or a paired plot reaches (plan item 53: it opens that plot's look popup). The geometry is the
// painters' own (plot rect, value domain, slot plan, the violin's outline at its own width), so a double-click never disagrees with what was
// drawn. Pure, no React; the box has its own (`statBoxHit`).

import { widthAt } from "../../lib/statMarkRule";
import { violinOutline } from "../../lib/statstage";
import { axisDomain } from "./statAxisPaint";
import { drawMarks, stripValueDomain, violinValueDomain } from "./statDrawMarks";
import { plotRect, type StatDrawData } from "./statRender";
import { slotPlan } from "./statRenderSlots";
import { stripDrawn } from "./statScaleValues";
import { stripLooksOf } from "./statStripLook";
import { violinLooksOf } from "./statViolinLookPaint";

export type LookTarget = { kind: "statViolin" | "statStrip"; label: string } | { kind: "statPaired" };

const NEAR = 6;

/** The look popup a double-click at `(x, y)` of a `width` x `height` canvas opens, or null where there is none. */
export function lookTargetAt(data: StatDrawData | null, width: number, height: number, x: number, y: number): LookTarget | null {
  if (!data) return null;
  const rect = plotRect(width, height, data);
  const inside = x >= rect.x && x <= rect.x + rect.w && y >= rect.y && y <= rect.y + rect.h;
  if (data.mode === "paired") return inside ? { kind: "statPaired" } : null;
  if (data.mode === "violin") {
    if (!data.violins.length) return null;
    const m = drawMarks(data);
    const domain = data.view?.y ?? axisDomain("y", violinValueDomain(data, m));
    const value = domain[0] + ((rect.y + rect.h - y) / rect.h) * (domain[1] - domain[0]);
    const plan = slotPlan(data.slots, data.violins.map((v) => v.label));
    const looks = violinLooksOf(data, m);
    for (let i = 0; i < data.violins.length; i++) {
      const slot = plan.slots[plan.groupSlot[i]];
      const hw = looks?.[i] ? (looks[i]!.width / 2) * (rect.w / plan.span) : slot.halfWidth * rect.w;
      const half = widthAt(violinOutline(data.violins[i].x, data.violins[i].density), value) * hw;
      if (Math.abs(x - (rect.x + slot.cx * rect.w)) <= half + 2) return { kind: "statViolin", label: data.violins[i].label };
    }
    return null;
  }
  if (data.mode === "strip") {
    if (!data.points.length) return null;
    const m = drawMarks(data);
    const domain = axisDomain("y", stripValueDomain(data), stripDrawn(data, m));
    const vy = (v: number) => rect.y + rect.h - ((v - domain[0]) / (domain[1] - domain[0])) * rect.h;
    const plan = slotPlan(data.slots, data.points.map((g) => g.label));
    const looks = stripLooksOf(data, m);
    for (let i = 0; i < data.points.length; i++) {
      const g = data.points[i];
      const slot = plan.slots[plan.groupSlot[i]];
      const cx = rect.x + slot.cx * rect.w;
      const hw = slot.halfWidth * rect.w * (looks?.[i]?.jitter ?? m.jitterWidth);
      let [top, bottom] = [Infinity, -Infinity]; // a loop, never `Math.min(...column)`: a long column overflows the stack
      for (const p of g.points) {
        const py = vy(p.value);
        if (py < top) top = py;
        if (py > bottom) bottom = py;
      }
      if (!g.points.length || Math.abs(x - cx) > hw + NEAR || y < top - NEAR || y > bottom + NEAR) continue;
      return { kind: "statStrip", label: g.label };
    }
  }
  return null;
}
