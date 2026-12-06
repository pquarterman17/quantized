// Canvas drawing of the point labels (lib/pointLabelLayout.ts) over a uPlot
// instance: each label sits up and to the right of its point in the curve's own
// colour, clipped to the plot area, and the layout's one-line message (a
// refusal or a thinning note) is printed bottom-left. The export draws the same
// list and message (`calc/figure_point_labels.py`).

import type uPlot from "uplot";

import { cssFamily } from "./annotationFont";
import { labelSlot, layoutMessage } from "./pointLabelLayout";
import { DEFAULT_TICK_PX, EXPORT_TICK_PT, labelMetrics, tickPxOf } from "./pointLabelMetrics";
import { drawAvoiding, overlapNote, type AvoidAnchor } from "./pointLabelsAvoidDraw";
import type { LabelLayout } from "./pointLabelText";
import { FIGURE_FAMILY } from "./figureFont";

const ratio = (): number => (typeof devicePixelRatio === "number" && devicePixelRatio > 0 ? devicePixelRatio : 1);

function ink(u: uPlot, col: number): string {
  const stroke = u.series[col]?.stroke;
  const v = typeof stroke === "function" ? stroke(u, col) : stroke;
  return typeof v === "string" ? v : getComputedStyle(document.documentElement).getPropertyValue("--text").trim() || "#222";
}

/** Draw `layout`; `plotted` maps a dataset channel to its uPlot series (index + 1). */
export function drawPointLabels(u: uPlot, layout: LabelLayout, plotted: readonly number[]): void {
  const message = layoutMessage(layout);
  if (layout.points.length === 0 && !message) return;
  const { ctx } = u;
  const { left, top, width, height } = u.bbox;
  const px = ratio();
  const css = getComputedStyle(document.documentElement);
  ctx.save();
  const family = FIGURE_FAMILY;
  // The labels keep the export's size relative to the ticks (lib/pointLabelMetrics.ts); the one-line note keeps its own 11 px.
  const tickPx = tickPxOf(u.axes?.[0]?.font, DEFAULT_TICK_PX * px);
  const m = labelMetrics(tickPx);
  const k = tickPx / EXPORT_TICK_PT; // canvas px per export point, as the metrics' own
  ctx.font = `${m.fontPx}px ${family}`;
  ctx.textBaseline = "alphabetic";
  ctx.textAlign = "left"; // uPlot leaves "right"/"center" from its axes; the labels and note are placed by their left edge
  ctx.beginPath();
  ctx.rect(left, top, width, height);
  ctx.clip();
  const anchors: AvoidAnchor[] = [];
  const mixed = layout.points.some((p) => p.av); // only some curves avoid overlaps: the others keep their plain labels
  for (const p of layout.points) {
    const col = plotted.indexOf(p.ch) + 1;
    if (col === 0 || u.series[col]?.show === false) continue;
    const x = u.valToPos(p.x, "x", true), y = u.valToPos(p.y, "y", true);
    if (!Number.isFinite(x) || !Number.isFinite(y)) continue;
    if (layout.avoid && (!mixed || p.av)) {
      const size = u.series[col]?.points?.size;
      const look = p.look; // size and font count here (the box is measured with them); the slot is the placement's
      anchors.push({
        text: p.text, x, y, importance: Math.abs(p.y), color: look?.color ?? ink(u, col), markerR: ((typeof size === "number" ? size : 5) / 2) * px,
        ...(look?.size || look?.font ? { fontPx: look.size ? look.size * k : m.fontPx, font: `${look.size ? look.size * k : m.fontPx}px ${look.font ? `${cssFamily(look.font)}, ` : ""}${family}` } : {}),
      });
      continue;
    }
    if (p.look) { // the curve's own look (wave 53): the slot rule is `labelSlot`, the export's `label_slot`
      const { look } = p;
      const slot = labelSlot(look);
      ctx.save();
      ctx.font = `${look.size ? look.size * k : m.fontPx}px ${look.font ? `${cssFamily(look.font)}, ` : ""}${family}`;
      ctx.fillStyle = look.color ?? ink(u, col);
      ctx.textAlign = slot.ha;
      ctx.textBaseline = slot.va === "baseline" ? "alphabetic" : slot.va;
      ctx.translate(x + slot.dx * k, y - slot.dy * k);
      if (look.angle) ctx.rotate((-look.angle * Math.PI) / 180);
      ctx.fillText(p.text, 0, 0);
      ctx.restore();
      continue;
    }
    ctx.fillStyle = ink(u, col);
    ctx.fillText(p.text, x + m.gap, y - m.gap);
  }
  const noteH = 11 * px * 1.2;
  const shown = layout.avoid ? overlapNote(drawAvoiding(u, anchors, layout.avoid, px, m, message ? noteH + 6 * px : 0)) : null;
  const text = shown ? (message ? `${message}; ${shown}` : shown) : message;
  if (text) {
    ctx.font = `${11 * px}px ${family}`;
    ctx.fillStyle = css.getPropertyValue("--text-dim").trim() || "#666";
    ctx.fillText(text, left + 6 * px, top + height - 6 * px, width - 12 * px);
  }
  ctx.restore();
}
