// Which box of a statistics box plot is under a point (the double-click that opens its look popup): the geometry `drawBoxesWithMarks` paints
// (plot rect, value domain, slot plan, the glyph of `lib/boxGlyph` at the box's own width), so a double-click can never disagree with what
// was drawn. A box is hit on its body, or within a few pixels of one of its lines (whiskers, caps, the stem of an I-shaped box, the median).
// Pure, no React.

import { boxGlyph, type Pt } from "../../lib/boxGlyph";
import { BOX_DEFAULTS, lookOf } from "../../lib/boxLook";
import { axisDomain, valueY } from "./statAxisPaint";
import { boxValueDomain, comparisonExtent, drawMarks } from "./statDrawMarks";
import { plotRect, type StatDrawData } from "./statRender";
import { slotPlan } from "./statRenderSlots";
import { boxDrawn } from "./statScaleValues";

const NEAR = 4;

function nearSegment(px: number, py: number, a: Pt, b: Pt): boolean {
  const [dx, dy] = [b[0] - a[0], b[1] - a[1]];
  const len2 = dx * dx + dy * dy;
  const t = len2 ? Math.max(0, Math.min(1, ((px - a[0]) * dx + (py - a[1]) * dy) / len2)) : 0;
  return Math.hypot(px - (a[0] + t * dx), py - (a[1] + t * dy)) <= NEAR;
}

function inside(px: number, py: number, poly: readonly Pt[]): boolean {
  let hit = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const [xi, yi] = poly[i];
    const [xj, yj] = poly[j];
    if (yi > py !== yj > py && px < ((xj - xi) * (py - yi)) / (yj - yi) + xi) hit = !hit;
  }
  return hit;
}

/** The label of the box standing at `(x, y)` in a `width` x `height` canvas, or null where no box is. */
export function boxLabelAt(data: StatDrawData | null, width: number, height: number, x: number, y: number): string | null {
  if (!data || data.mode !== "box" || !data.boxes.length) return null;
  const rect = plotRect(width, height, data);
  const m = drawMarks(data);
  const domain = data.view?.y ?? axisDomain("y", boxValueDomain(data.boxes, m, comparisonExtent(data)), boxDrawn(data.boxes, m));
  const vy = valueY(rect, domain);
  const plan = slotPlan(data.slots, data.boxes.map((b) => b.label));
  const slots = plan.groupSlot.map((i) => plan.slots[i]);
  for (let i = 0; i < data.boxes.length; i++) {
    const b = data.boxes[i];
    const look = lookOf(m.boxLooks, b.label);
    const cx = rect.x + slots[i].cx * rect.w;
    const hw = look ? (((look.width ?? BOX_DEFAULTS.width) / 100) / 2) * (rect.w / plan.span) : slots[i].halfWidth * rect.w;
    const g = boxGlyph(b, cx, hw, look?.style ?? "box", look?.capLength ?? BOX_DEFAULTS.capLength);
    const px = (p: Pt): Pt => [p[0], vy(p[1])];
    if (g.body && inside(x, y, g.body.map(px))) return b.label;
    for (const line of [...g.whiskers, ...g.caps, ...g.ibeam, g.median]) {
      for (let k = 1; k < line.length; k++) if (nearSegment(x, y, px(line[k - 1]), px(line[k]))) return b.label;
    }
  }
  return null;
}
