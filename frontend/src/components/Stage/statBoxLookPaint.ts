// Paints a box that carries a look (plan item 53, `lib/boxLook`): the glyph of `lib/boxGlyph` in the look's colours and widths, then the
// symbols for outliers, mean, median and percentiles. The export twin is `calc/figure_box_look.py`, which reads the SAME wire object
// (`boxLookWire`). A box with no look is not painted here: `statRenderBox` draws it as it always did.

import { deterministicJitter } from "../../lib/jitter";
import { boxGlyph, type Pt } from "../../lib/boxGlyph";
import { isExtremeOutlier } from "../../lib/boxExtreme";
import { boxLooksWire, type BoxLookWire, type MarkWire, type PercentileKey } from "../../lib/boxLook";
import { resolveToHex } from "../../lib/color";
import { markerSubpaths } from "../../lib/markers";
import { percentileBy, type BoxQuantile } from "../../lib/boxRule";
import { KIND_OUTLINE, isOpenKind, kindSubpath } from "../../lib/symbolGeometry";
import type { MarkerKind, MarkerShape } from "../../lib/seriesStyleTypes";
import { glyphColor } from "../../lib/statColor";
import type { ResolvedStatMarks } from "../../lib/statMarks";
import type { BoxStat } from "../../lib/statstage";
import type { StatDrawData } from "./statRender";

type BoxDraw = Extract<StatDrawData, { mode: "box" }>;

/** The wire object of every box of `d` (null: no look), as the screen and the export both read it. */
export function boxLooksOf(d: BoxDraw, m: ResolvedStatMarks): (BoxLookWire | null)[] | undefined {
  if (!m.boxLooks) return undefined;
  const bases = d.boxes.map((_, i) => resolveToHex(glyphColor(d.colorLevels, i)) ?? "#000000");
  return boxLooksWire(m.boxLooks, d.boxes.map((b) => b.label), bases, m.points === "outliers", m.jitterWidth);
}

/** One symbol of `size` px across centred on (x, y): the fill (null = open) and a 1 px edge. */
export function drawMarkSymbol(ctx: CanvasRenderingContext2D, mark: MarkWire, x: number, y: number): void {
  if (mark.opacity != null) {
    ctx.save();
    ctx.globalAlpha *= mark.opacity; // Origin's transparency of an outlier / extreme symbol (F-1160)
    drawMarkSymbol(ctx, { ...mark, opacity: undefined }, x, y);
    ctx.restore();
    return;
  }
  const r = mark.size / 2;
  ctx.beginPath();
  let closed = true;
  if (mark.shape === "circle") ctx.arc(x, y, r, 0, 2 * Math.PI);
  else {
    const kind = Object.hasOwn(KIND_OUTLINE, mark.shape) ? (mark.shape as MarkerKind) : null;
    const subs: Pt[][] = kind ? [kindSubpath(kind, x, y, r)] : markerSubpaths(mark.shape as MarkerShape, x, y, r);
    closed = kind ? !isOpenKind(kind) : subs.length === 1 && subs[0].length > 2;
    for (const sub of subs) {
      sub.forEach(([px, py], k) => (k ? ctx.lineTo(px, py) : ctx.moveTo(px, py)));
      if (closed) ctx.closePath();
    }
  }
  if (mark.fill && closed) {
    ctx.fillStyle = mark.fill;
    ctx.fill();
  }
  ctx.strokeStyle = mark.edge;
  ctx.lineWidth = 1;
  ctx.setLineDash([]);
  ctx.stroke();
}

/** The value of a percentile symbol over `sorted` raw values. */
export function percentileValue(sorted: readonly number[], p: PercentileKey, quantile: BoxQuantile | undefined): number {
  if (!sorted.length) return NaN;
  return p === "min" ? sorted[0] : p === "max" ? sorted[sorted.length - 1] : percentileBy(sorted, p, quantile ?? "linear");
}

function stroke(ctx: CanvasRenderingContext2D, lines: readonly Pt[][], vy: (v: number) => number, colour: string, width: number, dash: readonly number[] | null): void {
  if (!lines.length) return;
  ctx.strokeStyle = colour;
  ctx.lineWidth = width;
  ctx.setLineDash(dash ? [...dash] : []);
  ctx.beginPath();
  for (const line of lines) line.forEach(([x, y], k) => (k ? ctx.lineTo(x, vy(y)) : ctx.moveTo(x, vy(y))));
  ctx.stroke();
}

/** Paints one looked box centred on pixel `cx` with half width `hw` px; `values`: the group's finite values (for percentile symbols). */
export function paintLookedBox(
  ctx: CanvasRenderingContext2D, b: BoxStat, cx: number, hw: number, vy: (v: number) => number, w: BoxLookWire, values: readonly number[] | null, quantile: BoxQuantile | undefined,
): void {
  const g = boxGlyph(b, cx, hw, w.style, w.cap);
  ctx.save();
  ctx.lineCap = "butt";
  ctx.lineJoin = "miter";
  stroke(ctx, g.whiskers, vy, w.whisker, w.whisker_width, w.whisker_dash);
  stroke(ctx, g.caps, vy, w.whisker, w.cap_width ?? w.whisker_width, null);
  if (g.body) {
    ctx.beginPath();
    g.body.forEach(([x, y], k) => (k ? ctx.lineTo(x, vy(y)) : ctx.moveTo(x, vy(y))));
    ctx.closePath();
    ctx.globalAlpha = w.fill_alpha;
    ctx.fillStyle = w.fill;
    ctx.fill();
    ctx.globalAlpha = 1;
    ctx.strokeStyle = w.edge;
    ctx.lineWidth = w.edge_width;
    ctx.setLineDash([]);
    ctx.stroke();
  }
  stroke(ctx, g.ibeam, vy, w.edge, w.edge_width, null);
  stroke(ctx, g.median.length ? [g.median] : [], vy, w.median, w.median_width, null);
  ctx.restore();
  if (w.outliers) for (const f of b.fliers) drawMarkSymbol(ctx, w.extreme && isExtremeOutlier(b.q1, b.q3, f) ? w.extreme : w.outliers, cx, vy(f)); // F-1012: the Extreme node past 3 IQR
  if (w.mean && Number.isFinite(b.mean)) drawMarkSymbol(ctx, w.mean, cx, vy(b.mean));
  if (w.median_mark) drawMarkSymbol(ctx, w.median_mark, cx, vy(b.median));
  if (values) {
    const sorted = [...values].sort((p, q) => p - q);
    for (const p of w.percentiles) {
      const v = percentileValue(sorted, p.p, quantile);
      if (Number.isFinite(v)) drawMarkSymbol(ctx, p, cx, vy(v));
    }
  }
}

/** The x offset of a raw point from its box's centre, in the units of `hw` (the box's half width): over the box the jitter spreads across
 *  it; beside it the points stand in a column 1.5 half widths out, spread over 0.35 half widths. The export twin is `figure_box_look.point_x`. */
export function pointOffset(where: "over" | "left" | "right", unit: number, hw: number, jitter: number): number {
  if (where === "over") return unit * hw * jitter;
  return (where === "left" ? -1 : 1) * 1.5 * hw + unit * 0.35 * hw * jitter;
}

/** Paints the raw points of one looked box with the look's own symbol, size, colour and opacity; `selected`: rows to ring. */
export function paintLookedPoints(
  ctx: CanvasRenderingContext2D, group: { label: string; points: readonly { rowIndex: number; value: number }[] }, cx: number, hw: number,
  vy: (v: number) => number, w: NonNullable<BoxLookWire["points"]>, selected?: ReadonlySet<number> | null,
): void {
  const at = (p: { rowIndex: number }): number => cx + pointOffset(w.where, deterministicJitter(p.rowIndex, group.label), hw, w.jitter);
  ctx.save();
  ctx.globalAlpha = w.opacity;
  for (const p of group.points) drawMarkSymbol(ctx, { shape: w.shape, size: w.size, fill: w.fill, edge: w.edge }, at(p), vy(p.value));
  ctx.restore();
  if (!selected?.size) return;
  ctx.strokeStyle = w.edge;
  ctx.lineWidth = 1.5;
  for (const p of group.points) {
    if (!selected.has(p.rowIndex)) continue;
    ctx.beginPath();
    ctx.arc(at(p), vy(p.value), w.size / 2 + 1.5, 0, 2 * Math.PI);
    ctx.stroke();
  }
}
