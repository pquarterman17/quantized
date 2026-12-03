// Paints an Origin box page's colour legend and significance stars (`statPageMarks`), over the plot rect of a box / violin / strip draw.
// The export draws the same marks (`calc.figure_stat_page_marks`); the star's x is the box axis (`x = 0.5 .. n + 0.5`, box k at x = k), so a
// star sits at the same fraction of the plot on screen and in the figure (`tests/fixtures/wire/stat_page_marks.json`).

import { glyphColor } from "../../lib/statColor";
import { legendCtxFont, legendRowPitch } from "./statLegendFont";
import { bracketsOf, legendCorner, starsOf } from "./statPageMarks";
import type { Rect, StatDrawData } from "./statRender";

type Kind = Extract<StatDrawData, { mode: "box" | "violin" | "strip" }>;

const SWATCH = 12;

/** The fraction of the plot width a star at box-axis position `x` sits at, with `n` slots on the axis. */
export const starFraction = (x: number, n: number): number => (x - 0.5) / n;

/** The colour legend in `corner` (`legendCorner`: where it covers fewest stars and boxes): a swatch in colour `level` and its entry per row,
 *  boxed. Sets `ctx.font` itself. */
function drawColorLegend(ctx: CanvasRenderingContext2D, rect: Rect, rows: readonly { label: string; level: number }[], ink: string, corner: string) {
  ctx.font = legendCtxFont();
  ctx.textAlign = "left";
  ctx.textBaseline = "middle";
  const pitch = legendRowPitch();
  const widest = Math.max(0, ...rows.map((r) => ctx.measureText?.(r.label)?.width ?? 0));
  const w = SWATCH + 12 + widest;
  const h = rows.length * pitch + 4;
  const x = corner.endsWith("right") ? rect.x + rect.w - 6 - w : rect.x + 6;
  const y = corner.startsWith("lower") ? rect.y + rect.h - 6 - h : rect.y + 6;
  ctx.strokeStyle = ink;
  ctx.lineWidth = 1;
  ctx.strokeRect(x + 0.5, y + 0.5, w, rows.length * pitch + 4);
  rows.forEach((r, k) => {
    const cy = y + 2 + pitch / 2 + k * pitch;
    ctx.fillStyle = glyphColor([r.level], 0);
    ctx.fillRect(x + 4, cy - SWATCH / 2, SWATCH, SWATCH);
    ctx.fillStyle = ink;
    ctx.fillText(r.label, x + SWATCH + 8, cy);
  });
}

/** The page's legend (while the plot's legend setting is on) and its stars, in `ink`. `vy` maps a value to a pixel, `domain` is the drawn value
 *  axis: a star outside it is not painted, and neither is any while the axis has not the slot count the stars were measured on. */
export function drawPageMarks(ctx: CanvasRenderingContext2D, rect: Rect, d: Kind, vy: (v: number) => number, domain: readonly [number, number], ink: string) {
  const pm = d.pageMarks;
  if (!pm) return;
  ctx.save();
  if (pm.legend && d.showLegend !== false) drawColorLegend(ctx, rect, pm.legend, ink, legendCorner(d, domain));
  const stars = starsOf(d);
  if (stars.length && pm.slots > 0) {
    ctx.fillStyle = ink;
    ctx.font = "13px sans-serif";
    ctx.textAlign = "center";
    for (const s of stars) {
      if (s.y < domain[0] || s.y > domain[1]) continue;
      ctx.textBaseline = s.anchor === "tc" ? "top" : "bottom";
      ctx.fillText(s.text, rect.x + starFraction(s.x, pm.slots) * rect.w, vy(s.y));
    }
  }
  if (pm.slots > 0) {
    ctx.strokeStyle = ink;
    ctx.lineWidth = 1;
    const px = (x: number) => rect.x + starFraction(x, pm.slots) * rect.w;
    for (const b of bracketsOf(d)) {
      if ([b.y1, b.y2, b.bar].some((v) => v < domain[0] || v > domain[1])) continue; // never clamped into another place
      ctx.beginPath();
      ctx.moveTo(px(b.x1), vy(b.y1));
      ctx.lineTo(px(b.x1), vy(b.bar));
      ctx.lineTo(px(b.x2), vy(b.bar));
      ctx.lineTo(px(b.x2), vy(b.y2));
      ctx.stroke();
    }
  }
  ctx.restore();
}
