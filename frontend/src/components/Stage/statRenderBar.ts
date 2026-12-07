// Bar (gap #20 categorical plots: grouped / stacked, error bars) for the
// Canvas2D statistical stage. Moved out of `statRender.ts` (P2.6 box 2) — that
// dispatcher sat on its line pin, and the missing-level work changes this
// painter more than any other:
//
//   * a series with NO finite value in a category (mean NaN, n=0) draws no bar
//     at all. It used to draw a 1-pixel bar at zero, which reads as "the mean
//     is 0" — a missing value dressed up as a measurement;
//   * a category whose every series is empty is an EMPTY slot, marked `n=0`
//     mid-panel exactly like the box family's (`statRenderSlots`), and
//     `calc.figure_categorical` does the same on export;
//   * `n=` captions are gated by `showN` and sit above the error whisker
//     (`lib/groupAxis.barCountAnchor`, the export's rule too);
//   * P2.6 box 1: a GROUPED bar can carry its raw points (jittered, in ink so
//     they read against the bar's fill) and a summary marker — the rules are
//     `statBarMarks`' and the export draws them identically.

import type { BarSeriesStat } from "../../lib/barlayout";
import { BAR_CAP, barGeometry, barRule } from "../../lib/barGeometry";
import { stackedSegments, stackedTotal } from "../../lib/barMatrix";
import { barCountAnchor } from "../../lib/groupAxis";
import { categorySlots } from "../../lib/statstage";
import { seriesColor } from "../../lib/uplotOpts";
import { axisStyleOf, barDomain, barErrorHalf, drawMarks, type DrawMarks } from "./statDrawMarks";
import { drawBarValues } from "./statBarValuePaint";
import { drawComparisons } from "./statDrawComparisons";
import { drawValueAxis, type Rect, type StatDrawData } from "./statRender";
import { drawCategoryAxis } from "./statRenderAxes";
import { drawJitteredPoints, drawSummaryGlyph } from "./statRenderBox";
import { drawLegendKey } from "./statLegendFont";
import { barLegendCorner } from "./statBarLegendPlace";
import { paintStatBar } from "./statBarPaint";
import { drawCountLabel, drawEmptySlotMarkers } from "./statRenderSlots";
import { axisDomain, axisSide, valueY } from "./statAxisPaint";
import type { SeriesLook } from "../../lib/statSeriesLooks";
import { barDrawn } from "./statScaleValues";
import { whiskerOnBar } from "./statWhiskerFace";

/** A vertical error-bar whisker (± the draw's error-bar kind — SEM by
 *  default, or SD / 95% t-CI, P2.6 box 1) with end caps, matching box mode's
 *  whisker/cap drawing. */
function drawWhisker(
  ctx: CanvasRenderingContext2D,
  cx: number,
  yLo: number,
  yHi: number,
  capHalfWidth: number,
  color: string,
  onBar?: { ink: string; x: number; y: number; w: number; h: number },
) {
  const stroke = (c: string) => {
    ctx.strokeStyle = c;
    ctx.lineWidth = 1.25;
    ctx.beginPath();
    ctx.moveTo(cx, yLo);
    ctx.lineTo(cx, yHi);
    ctx.moveTo(cx - capHalfWidth, yLo);
    ctx.lineTo(cx + capHalfWidth, yLo);
    ctx.moveTo(cx - capHalfWidth, yHi);
    ctx.lineTo(cx + capHalfWidth, yHi);
    ctx.stroke();
  };
  stroke(color);
  if (!onBar) return;
  // the part on a bar that is nearly the whisker's ink is drawn again in the bar's contrast ink (`lib/barWhiskerInk`)
  ctx.save();
  ctx.beginPath();
  ctx.rect(onBar.x, onBar.y, onBar.w, onBar.h);
  ctx.clip();
  stroke(onBar.ink);
  ctx.restore();
}

/** One grouped bar's P2.6 marks: its raw points ("all" / outliers), the
 *  box family's deterministic `(row, category)` jitter scaled by the bar's
 *  half-width, then the summary glyph — a diamond on the bar's mean (its
 *  whisker is already the error bar) or a square at the cell's median. */
export function drawBarCellMarks(
  ctx: CanvasRenderingContext2D,
  d: Extract<StatDrawData, { mode: "bar" }>,
  s: BarSeriesStat,
  label: string,
  barCx: number,
  hw: number,
  vy: (v: number) => number,
  ink: string,
  m: DrawMarks,
) {
  const raw = s.raw;
  if (raw && m.points !== "none") {
    drawJitteredPoints(ctx, { label, points: raw.points }, barCx, hw, vy, ink, m.jitterWidth, d.selectedRows, m.points, raw);
  }
  if (m.summary === "mean" && Number.isFinite(s.mean)) drawSummaryGlyph(ctx, barCx, vy(s.mean), "mean", ink);
  else if (m.summary === "median" && raw) drawSummaryGlyph(ctx, barCx, vy(raw.median), "median", ink);
}

export function drawBar(
  ctx: CanvasRenderingContext2D,
  rect: Rect,
  d: Extract<StatDrawData, { mode: "bar" }>,
  ink: string,
  muted: string,
) {
  const groups = d.data.groups;
  if (!groups.length) return;
  const nSeries = d.data.seriesLabels.length;
  // Review finding 10: resolved ONCE and shared with every `barErrorHalf`
  // call below, rather than once per group/series.
  const m = drawMarks(d);

  // Domain: every drawn extent (bar top/bottom ± error), always including 0,
  // or the draw's fixed `valueRange` — shared with the click hit-test.
  const domain = d.view?.y ?? axisDomain("y", barDomain(d, m), barDrawn(d, m));
  drawValueAxis(ctx, rect, domain, d.valueLabel, ink, muted);
  const slots = categorySlots(groups.length);
  const rule = barRule(m);
  const boxes = barGeometry(nSeries, false, rule);
  const stackBar = barGeometry(nSeries, true, rule)[0]!;
  drawCategoryAxis(ctx, rect, slots, groups.map((g) => g.label), d.groupLabel, ink, muted, axisStyleOf(d));
  const empty = groups.flatMap((g, i) => (g.series.every((s) => s.n === 0) ? [i] : []));
  drawEmptySlotMarkers(ctx, rect, slots, empty, muted);
  const showN = d.showN !== false;

  const vy = valueY(rect, domain);
  const baseY = vy(axisSide("y")?.scale === "linear" || !axisSide("y") ? 0 : Math.min(domain[0], domain[1])); // bars rise from zero, or from the lower end of a log axis
  // A fixed range (an Origin layer's zoomed Y) cuts bars at the frame, as Origin does.
  const clip = !!d.valueRange || !!d.view;
  if (clip) {
    ctx.save();
    ctx.beginPath();
    ctx.rect(rect.x, rect.y, rect.w, rect.h);
    ctx.clip();
  }

  groups.forEach((g, gi) => {
    const slot = slots[gi];
    const cx = rect.x + slot.cx * rect.w;
    const slotW = rect.w / groups.length; // the shared bar rule is in slots (`lib/barGeometry`), the export's too
    const capHalf = (BAR_CAP * slotW) / 2;

    if (d.stacked) {
      const hw = (stackBar.width * slotW) / 2;
      const segs = stackedSegments(g.series);
      let lastOn = undefined as { color: string; look: SeriesLook | undefined; rect: { x: number; y: number; w: number; h: number } } | undefined;
      segs.forEach((seg, si) => {
        if (!Number.isFinite(g.series[si].mean)) return;
        const look = m.seriesLooks?.[d.data.seriesLabels[si] ?? ""]; // wave 50: the series' own look
        const color = d.colorLevels?.[gi] != null || !look?.color ? seriesColor(d.colorLevels?.[gi] ?? si) : seriesColor(0, { color: look.color }); // Color-by: the category's level
        const yTop = vy(seg.top);
        const yBot = seg.base === 0 ? baseY : vy(seg.base);
        paintStatBar(ctx, color, look, cx - hw, yTop, hw * 2, Math.max(1, yBot - yTop));
        if (si === segs.length - 1) lastOn = { color, look, rect: { x: cx - hw, y: yTop, w: hw * 2, h: Math.max(1, yBot - yTop) } };
      });
      const last = g.series[g.series.length - 1];
      const half = last ? barErrorHalf(d, last, m) : NaN;
      if (Number.isFinite(half)) {
        const top = stackedTotal(g.series);
        const inside = lastOn ? whiskerOnBar(ink, lastOn.color, lastOn.look) : null;
        drawWhisker(ctx, cx, vy(top + half), vy(top - half), capHalf, ink, inside && lastOn ? { ink: inside, ...lastOn.rect } : undefined);
      }
    } else {
      g.series.forEach((s, si) => {
        const sub = boxes[si];
        const barCx = cx + sub.offset * slotW;
        const hw = (sub.width * slotW) / 2;
        const half = barErrorHalf(d, s, m);
        if (showN) drawCountLabel(ctx, barCx, vy(barCountAnchor(s.mean, half)), s.n, muted, rect.t?.note);
        if (!Number.isFinite(s.mean)) return;
        const look = m.seriesLooks?.[d.data.seriesLabels[si] ?? ""]; // wave 50: the series' own look
        const color = d.colorLevels?.[gi] != null || !look?.color ? seriesColor(d.colorLevels?.[gi] ?? si) : seriesColor(0, { color: look.color }); // Color-by: the category's level
        const yTop = vy(Math.max(s.mean, 0));
        const yBot = s.mean < 0 ? vy(s.mean) : baseY;
        paintStatBar(ctx, color, look, barCx - hw, yTop, hw * 2, Math.max(1, yBot - yTop));
        if (Number.isFinite(half)) {
          const inside = whiskerOnBar(ink, color, look);
          drawWhisker(ctx, barCx, vy(s.mean + half), vy(s.mean - half), capHalf, ink, inside ? { ink: inside, x: barCx - hw, y: yTop, w: hw * 2, h: Math.max(1, yBot - yTop) } : undefined);
        }
        drawBarCellMarks(ctx, d, s, g.label, barCx, hw, vy, ink, m);
      });
    }
  });
  if (clip) ctx.restore();
  drawBarValues(ctx, rect, d, m, slots, vy, baseY, ink);
  drawComparisons(ctx, rect, slots, vy, d.comparisons, ink);
  // The plot's own legend setting (`showLegend`), the rule the export follows too (calc.figure_categorical).
  if (d.showLegend && nSeries > 1) drawLegendKey(ctx, rect, d.data.seriesLabels.map((label, k) => ({ label, color: m.seriesLooks?.[label]?.color ? seriesColor(0, { color: m.seriesLooks[label]!.color }) : seriesColor(k), look: m.seriesLooks?.[label] })), ink, barLegendCorner(d) ?? undefined);
}
