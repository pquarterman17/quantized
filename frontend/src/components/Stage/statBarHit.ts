// Which series' bar is under a point of the Stat Stage's bar chart (wave 50, the double-click that opens its look dialog): the same
// geometry `statRenderBar.drawBar` paints (plot rect, value domain, category slots, grouped sub-slots or stacked segments), so a
// double-click can never disagree with what was drawn. Pure, no React.

import { barGeometry, barRule } from "../../lib/barGeometry";
import { stackedSegments } from "../../lib/barMatrix";
import { categorySlots } from "../../lib/statstage";
import { barDomain, drawMarks } from "./statDrawMarks";
import { plotRect, type StatDrawData } from "./statRender";

/** The name of the series whose bar stands at `(x, y)` in a `width` x `height` canvas, or null where no bar is. */
export function barSeriesAt(data: StatDrawData | null, width: number, height: number, x: number, y: number): string | null {
  if (!data || data.mode !== "bar" || !data.data.groups.length) return null;
  const rect = plotRect(width, height, data);
  const domain = data.view?.y ?? barDomain(data);
  const vy = (v: number): number => rect.y + rect.h - ((v - domain[0]) / (domain[1] - domain[0])) * rect.h;
  const groups = data.data.groups;
  const slots = categorySlots(groups.length);
  const labels = data.data.seriesLabels;
  const rule = barRule(drawMarks(data));
  const inside = (cx: number, hw: number, top: number, bottom: number): boolean => x >= cx - hw && x <= cx + hw && y >= Math.min(top, bottom) && y <= Math.max(top, bottom);
  for (let gi = 0; gi < groups.length; gi++) {
    const g = groups[gi];
    const slot = slots[gi];
    const cx = rect.x + slot.cx * rect.w;
    if (data.stacked) {
      const hw = (barGeometry(labels.length, true, rule)[0]!.width * rect.w / groups.length) / 2;
      const segs = stackedSegments(g.series);
      for (let si = 0; si < segs.length; si++) {
        if (Number.isFinite(g.series[si].mean) && inside(cx, hw, vy(segs[si].top), vy(segs[si].base))) return labels[si] ?? null;
      }
    } else {
      const slotW = rect.w / groups.length;
      const sub = barGeometry(labels.length, false, rule);
      for (let si = 0; si < g.series.length; si++) {
        const s = g.series[si];
        if (Number.isFinite(s.mean) && inside(cx + sub[si].offset * slotW, (sub[si].width * slotW) / 2, vy(Math.max(s.mean, 0)), vy(Math.min(s.mean, 0)))) return labels[si] ?? null;
      }
    }
  }
  return null;
}
