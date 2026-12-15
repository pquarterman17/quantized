// Paints an Origin box page's colour legend and significance stars (`statPageMarks`), over the plot rect of a box / violin / strip draw.
// The export draws the same marks (`calc.figure_stat_page_marks`); the star's x is the box axis (`x = 0.5 .. n + 0.5`, box k at x = k), so a
// star sits at the same fraction of the plot on screen and in the figure (`tests/fixtures/wire/stat_page_marks.json`).

import { glyphColor } from "../../lib/statColor";
import { legendCtxFont, legendPx, legendRowPitch } from "./statLegendFont";
import { entryWidthPx, outsideRowsPx, type LegendPlace } from "./statLegendFit";
import { labelWidth } from "./statLabelMetrics";
import { legendFills } from "./statLegendFills";
import { bracketsOf, legendDomain, legendPlace, OUTSIDE_ROW, starsOf } from "./statPageMarks";
import { CAP_HALF_SLOT, STAR_CHAR_EM, STAR_GAP_PT, STAR_SIZE_EM, starNudge, starPlace, type StarArm } from "./statStarPlace";
import type { Rect, StatDrawData } from "./statRender";
import { figureFont } from "../../lib/figureFont";

type Kind = Extract<StatDrawData, { mode: "box" | "violin" | "strip" }>;

const SWATCH = 12;

/** The fraction of the plot width a star at box-axis position `x` sits at, with `n` slots on the axis. */
export const starFraction = (x: number, n: number): number => (x - 0.5) / n;

/** The colour legend in `place` (`legendPlace`: Origin's own place, a free corner, or the band above the plot the layout reserved): a swatch in
 *  colour `level` and its entry per row, boxed; outside, the entries fill `place.rows` rows column by column. Sets `ctx.font` itself. */
function drawColorLegend(
  ctx: CanvasRenderingContext2D, rect: Rect, rows: readonly { label: string; level: number }[], ink: string, place: LegendPlace, slots: number, domain: readonly [number, number],
  fills: readonly (string | null)[] = [],
) {
  ctx.font = legendCtxFont();
  ctx.textAlign = "left";
  ctx.textBaseline = "middle";
  const outside = place.loc === "outside";
  const pitch = outside ? OUTSIDE_ROW : legendRowPitch();
  const labels = rows.map((r) => r.label);
  const widest = Math.max(0, ...rows.map((r) => ctx.measureText?.(r.label)?.width ?? 0));
  // outside, the layout (`legendBand`) fixed the rows from the plot's width on its own estimate: the same columns here
  // outside, an entry is as wide as the widest text DRAWN (measured here, the layout's estimate at the same text size), so the frame holds every entry and a gap separates them
  const px = legendPx();
  const at10 = (t: string) => ((ctx.measureText?.(t)?.width ?? labelWidth(t) * (px / 10)) * 10) / px;
  const entryW = outside ? entryWidthPx(labels, at10, px) : SWATCH + 12 + widest;
  const nrows = outside ? outsideRowsPx(labels, rect.w, labelWidth, px) : rows.length;
  const w = Math.ceil(rows.length / nrows) * entryW;
  const h = nrows * pitch + 4;
  let x = place.loc.endsWith("right") ? rect.x + rect.w - 6 - w : rect.x + 6;
  let y = place.loc.startsWith("lower") ? rect.y + rect.h - 6 - h : rect.y + 6;
  if (place.at) {
    x = rect.x + starFraction(place.at.x, slots) * rect.w;
    y = rect.y + (1 - (place.at.y - domain[0]) / (domain[1] - domain[0])) * rect.h;
  } else if (outside) {
    x = rect.x;
    y = 4;
  }
  ctx.strokeStyle = ink;
  ctx.lineWidth = 1;
  ctx.strokeRect(x + 0.5, y + 0.5, w, h);
  rows.forEach((r, k) => {
    const cx = x + Math.floor(k / nrows) * entryW;
    const cy = y + 2 + pitch / 2 + (k % nrows) * pitch;
    ctx.fillStyle = fills[k] ?? glyphColor([r.level], 0); // the colour its boxes are drawn in
    ctx.fillRect(cx + 4, cy - SWATCH / 2, SWATCH, SWATCH);
    ctx.fillStyle = ink;
    ctx.fillText(r.label, cx + SWATCH + 8, cy);
  });
}

/** The page's legend (while the plot's legend setting is on) and its stars, in `ink`. `vy` maps a value to a pixel, `domain` is the drawn value
 *  axis: a star outside it is not painted, and neither is any while the axis has not the slot count the stars were measured on. */
export function drawPageMarks(ctx: CanvasRenderingContext2D, rect: Rect, d: Kind, vy: (v: number) => number, domain: readonly [number, number], ink: string) {
  const pm = d.pageMarks;
  if (!pm) return;
  ctx.save();
  const where = legendDomain(d);
  const place: LegendPlace = where ? legendPlace(d, where) : { loc: "upper left" }; // no known axis: the corner, as the export draws it
  if (pm.legend && d.showLegend !== false) drawColorLegend(ctx, rect, pm.legend, ink, place, pm.slots, where ?? [0, 1], legendFills(d));
  const stars = starsOf(d);
  if (stars.length && pm.slots > 0) {
    ctx.fillStyle = ink;
    ctx.font = figureFont(13);
    ctx.textAlign = "center";
    const shown = bracketsOf(d).filter((b) => ![b.y1, b.y2, b.bar].some((v) => v < domain[0] || v > domain[1]));
    for (const s of stars) {
      if (s.y < domain[0] || s.y > domain[1]) continue;
      // clear of the bar of the bracket it stands in, and inside the frame (`statStarPlace`; lengths in px, y up)
      const within = shown.filter((b) => s.x >= Math.min(b.x1, b.x2) && s.x <= Math.max(b.x1, b.x2));
      const bars = within.map((b) => -vy(b.bar));
      const gap = (STAR_GAP_PT * 4) / 3;
      const at = starPlace(s.anchor === "tc" ? "tc" : "bc", -vy(s.y), bars, STAR_SIZE_EM * 13, gap, -(rect.y + rect.h), -rect.y);
      // a star that hangs inside its bracket keeps clear of the whisker caps under the arms (`starNudge`; the export's twin is `figure_star_place`)
      const px = (x: number) => rect.x + starFraction(x, pm.slots) * rect.w;
      const arms: StarArm[] = within.flatMap((b) => [{ x: px(b.x1), y: -vy(b.y1), bar: -vy(b.bar) }, { x: px(b.x2), y: -vy(b.y2), bar: -vy(b.bar) }]);
      const cx = starNudge(px(s.x), at.anchor, at.y, STAR_SIZE_EM * 13, s.text.length * STAR_CHAR_EM * 13, arms, CAP_HALF_SLOT * (rect.w / pm.slots), gap);
      ctx.textBaseline = at.anchor === "tc" ? "top" : "bottom";
      ctx.fillText(s.text, cx, -at.y);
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
