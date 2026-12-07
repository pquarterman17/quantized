// The Stat Stage's ridgeline canvas (plan item 20): one filled Gaussian-KDE
// curve per group, stacked, the first group on top. Every vertex comes from
// `lib/statRidgeline.ridgelineGeometry`, which `calc/statplots_ridgeline.py`
// mirrors for the matplotlib export (`calc/figure_dist2.py`) and the wire
// fixture `tests/fixtures/wire/stat_ridgeline.json` pins; this file only maps
// data coordinates to pixels. The curves are the violin's KDE (the same
// bandwidth rules), so a ridge is a violin's half-outline.

import { RIDGE_FILL_ALPHA, RIDGE_OUTLINE_COLOR, ridgelineGeometry, type RidgeBw, type RidgelineWire } from "../../lib/statRidgeline";
import { ridgeColorOf, ridgeLegendRows } from "../../lib/statDist2Extra";
import { seriesColor } from "../../lib/uplotOpts";
import { drawLegendKey } from "./statLegendFont";
import { drawNumericXAxis, type Rect } from "./statRender";
import { axisDomain } from "./statAxisPaint";
import { LEGACY_TEXT, figureFont } from "../../lib/niceTicks";

export interface RidgelineDraw {
  mode: "ridgeline";
  wire: RidgelineWire;
  /** The group names (top row first) and the finite values behind each ridge
   *  (what the export re-sends). */
  labels: string[];
  groups: number[][];
  /** The tallest peak in row spacings, and the bandwidth the curves were made with. */
  overlap: number;
  bw: RidgeBw;
  /** Every ridge scaled to its own peak (else one shared scale). */
  each?: boolean;
  /** Each ridge's colour level (palette entry; null: its position). A facet panel sets it so a
   *  level keeps one colour in every panel (`computeRidgelineDraw`'s `universe`). */
  colorLevels?: (number | null)[];
  /** Facet grids: the tallest density over every panel (one shared scale), else this panel's own. */
  sharedMax?: number;
  valueLabel: string;
  /** False: draw no x title (a facet grid draws one for all its panels, `statFacetRidge`). */
  xTitle?: boolean;
  /** Opt-in (`lib/statDist2Extra`): palette entries replaced by index, and a legend of the ridges. */
  colors?: (string | null)[];
  legend?: boolean;
  /** Opt-in look and value window (`lib/statDist2Extra`, `RidgeLook`): the limits of the value axis (either may be absent),
   *  the bandwidths each density extends past its data (it is in `wire`), the fill opacity and an outline over the fill. */
  xMin?: number;
  xMax?: number;
  cut?: number;
  alpha?: number;
  outline?: boolean;
  /** The plot's own legend setting (`PlotView.showLegend`, stamped by the stage): false draws no legend even when `legend` is on. */
  showLegend?: boolean;
}

/** The colour of ridge `k` (palette level `colorLevels[k] ?? k`, the replaced entry when set): the export paints the same. */
export const ridgeColorFor = (d: Pick<RidgelineDraw, "colors" | "colorLevels">, k: number): string => ridgeColorOf(d.colors, d.colorLevels?.[k] ?? k, seriesColor);

/** The gap between a row name's right edge and the plot (the name is drawn at `rect.x - NAME_GAP`). */
const NAME_GAP = 7;

/** The left margin the row names need: the longest name whole plus the gap and 4 px to spare, never
 *  below `base`, never over a third of the canvas (a longer name is cut by `ridgeName`). */
export function ridgelineLeft(d: Pick<RidgelineDraw, "labels">, w: number, base: number, tick = 10): number {
  const longest = Math.max(0, ...d.labels.map((s) => s.length));
  return Math.min(Math.max(base, 0.6 * tick * longest + NAME_GAP + 4), Math.max(base, w * 0.35));
}

/** The row name as drawn left of a plot starting at `left`: whole when it fits, else cut with an
 *  ellipsis so its box (`NAME_PX` a character, right edge at `left - NAME_GAP`) stays on the canvas. */
export function ridgeName(label: string, left: number, tick = 10): string {
  const room = Math.max(3, Math.floor((left - NAME_GAP - 2) / (0.6 * tick)));
  return label.length > room ? `${label.slice(0, room - 1)}…` : label;
}

export function drawRidgeline(ctx: CanvasRenderingContext2D, rect: Rect, d: RidgelineDraw, ink: string, muted: string) {
  const geo = ridgelineGeometry(d.wire, d.overlap, d.each, d.sharedMax, d.xMin, d.xMax);
  const [x0, x1] = axisDomain("x", geo.domain); // the page's typed range and reversal
  const [y0, y1] = geo.y_domain;
  const sx = (v: number) => rect.x + ((v - x0) / (x1 - x0)) * rect.w;
  const sy = (v: number) => rect.y + rect.h - ((v - y0) / (y1 - y0)) * rect.h;
  drawNumericXAxis(ctx, rect, [x0, x1], d.xTitle === false ? "" : d.valueLabel, ink, muted);

  const tick = (rect.t ?? LEGACY_TEXT).tick;
  ctx.font = figureFont(tick);
  ctx.fillStyle = muted;
  ctx.textAlign = "right";
  ctx.textBaseline = "middle";
  geo.baselines.forEach((b, k) => ctx.fillText(ridgeName(d.labels[k] ?? `group ${k + 1}`, rect.x, tick), rect.x - NAME_GAP, sy(b)));

  ctx.save();
  ctx.beginPath();
  ctx.rect(rect.x, rect.y, rect.w, rect.h);
  ctx.clip();
  const path = (pts: readonly [number, number][]) => {
    ctx.beginPath();
    pts.forEach(([x, y], i) => (i ? ctx.lineTo(sx(x), sy(y)) : ctx.moveTo(sx(x), sy(y))));
  };
  geo.ridges.forEach((ridge, k) => {
    const color = ridgeColorFor(d, k);
    path(ridge.fill);
    ctx.closePath();
    ctx.globalAlpha = d.alpha ?? RIDGE_FILL_ALPHA;
    ctx.fillStyle = color;
    ctx.fill();
    ctx.globalAlpha = 1;
    ctx.strokeStyle = color;
    ctx.lineWidth = 1.5;
    path(ridge.line);
    ctx.stroke();
    if (d.outline) {
      ctx.strokeStyle = RIDGE_OUTLINE_COLOR;
      path(ridge.fill); // the open path base, curve, base: the curve and the two ends, no line along the baseline
      ctx.stroke();
    }
  });
  ctx.restore();
  if (d.legend && d.showLegend !== false) drawLegendKey(ctx, rect, ridgeLegendRows(d.labels, (k) => ridgeColorFor(d, k)), ink);
}
