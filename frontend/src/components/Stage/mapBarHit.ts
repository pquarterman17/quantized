// Whether a pointer position (canvas CSS px) is on the 2-D map's colour bar or its numbers: a double-click there opens the
// "Colour map" popup. Built off the SAME margins and rectangles the painter uses, so it follows the bar to any side.

import type { MapPayload } from "../../lib/mapdataFetch";
import { barGeometry } from "./mapBarLayout";
import { plotRect } from "./mapRender";
import { BAR_LEFT, BAR_W, mapMargins } from "./mapTextLayout";

export function onColourBar(p: MapPayload, w: number, h: number, x: number, y: number): boolean {
  const m = mapMargins(w, p.bar, h);
  const rect = plotRect(p, w, h);
  const pad = 6;
  if (!p.bar) return x >= w - m.right + BAR_LEFT - pad && x <= w - m.right + BAR_LEFT + BAR_W + m.t.tick * 4 && y >= rect.y && y <= rect.y + rect.h;
  const bar = p.bar;
  if (!bar.show) return false;
  const g = barGeometry(rect, m, bar, w, h, m.t);
  const reach = g.vertical ? g.px.labelsW + 8 : g.px.labelsH + 6;
  const [x0, x1] = g.vertical ? (g.labelSide === "right" ? [g.x, g.x + g.w + reach] : [g.x - reach, g.x + g.w]) : [g.x, g.x + g.w];
  const [y0, y1] = g.vertical ? [g.y, g.y + g.h] : g.labelSide === "top" ? [g.y - reach, g.y + g.h] : [g.y, g.y + g.h + reach];
  return x >= x0 - pad && x <= x1 + pad && y >= y0 - pad && y <= y1 + pad;
}
