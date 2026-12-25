// The two numeric axes every Stat painter shares (moved out of `statRender.ts`): the vertical value axis and the
// horizontal numeric axis. They apply the page's axis settings (`statAxisPaint`: typed title, step, minor ticks, number
// format, grid, a reversed or scaled domain) and, with none set, draw exactly what they always drew.

import { gridDash } from "../../lib/axisStyleExtras";
import { LEGACY_TEXT, figureFont, niceTicks } from "../../lib/niceTicks";
import { keptLabels } from "../../lib/tickLabelThin";
import type { AxisGrid } from "../../lib/axisFormat";
import { axisCaption, axisFrac, axisLineShown, axisSide, axisTicks, recordAxis, type TickSet } from "./statAxisPaint";
import { cssVar, fmt, type Rect } from "./statRender";
import { xTitleDy, yTitleX } from "./statTextLayout";
import { noteTitleBox, noteYTitle } from "../../lib/pageTitleBoxes";
import { fitTitleScaled } from "./titleFit";
import { neighbourRightOf, noteFrame, slotYTitleX } from "./statYTitleSlot";
import { noteDrawnText, textWidth } from "./statTitleHit";
import { isHtml } from "../../lib/ownDocument";

/** Draw the rotated Y title `full` of the panel `rect` (set smaller to hold its height, cut only at the smallest size) at `x`, or at the nearest place clear of a neighbouring
 *  panel's frame; not at all, with the full text in the canvas's tooltip, when there is none (`statYTitleSlot`). */
function drawYTitle(ctx: CanvasRenderingContext2D, rect: Rect, x0: number, size: number, tickW: number, full: string): void {
  noteFrame(ctx, { left: rect.x, top: rect.y, width: rect.w, height: rect.h });
  const font = typeof ctx.font === "string" ? ctx.font : "";
  const { text, scale } = fitTitleScaled(ctx, full, rect.h, Number(/([\d.]+)px/.exec(font)?.[1]) || size);
  const len = typeof ctx.measureText === "function" ? (ctx.measureText(text)?.width ?? 0) * scale : 0;
  const cy = rect.y + rect.h / 2;
  const x = slotYTitleX(x0, size, rect.x, tickW, neighbourRightOf(ctx, rect.x, cy - len / 2, cy + len / 2));
  if (isHtml(ctx.canvas, "canvas")) ctx.canvas.title = x === null ? full : "";
  if (x === null) return noteTitleBox(ctx, "y", null);
  ctx.save();
  if (scale < 1 && font) ctx.font = font.replace(/([\d.]+)px/, (_m, px: string) => `${+(Number(px) * scale).toFixed(2)}px`);
  ctx.translate(x, cy);
  ctx.rotate(-Math.PI / 2);
  ctx.textAlign = "center";
  ctx.textBaseline = "top";
  ctx.fillText(text, 0, 0);
  ctx.restore();
  noteYTitle(ctx, x, cy, size, text);
  noteDrawnText(ctx, { kind: "y", text: full, box: { left: x, top: cy - len / 2, width: size, height: len } });
}

/** Draw the X title `text` centred at (`cx`, `top`) and note it for in-place typing. */
function drawXTitle(ctx: CanvasRenderingContext2D, text: string, cx: number, top: number, size: number): void {
  ctx.fillText(text, cx, top);
  const w = textWidth(ctx, text);
  noteDrawnText(ctx, { kind: "x", text, box: { left: cx - w / 2, top, width: w, height: size } });
}

/** The page's grid, under the marks: a line across the plot at each tick of `ticks`. `horizontal`: a value axis. */
function drawGrid(ctx: CanvasRenderingContext2D, rect: Rect, grid: AxisGrid, ticks: TickSet, at: (v: number) => number, horizontal: boolean) {
  ctx.save();
  ctx.strokeStyle = grid.color ?? cssVar("--grid-line", "#8884");
  ctx.lineWidth = 1;
  ctx.setLineDash(gridDash(grid.dash)); // the X-Y plot's own table, so every kind the popup offers draws here too
  const line = (v: number) => {
    const p = at(v);
    ctx.beginPath();
    ctx.moveTo(horizontal ? rect.x : p, horizontal ? p : rect.y);
    ctx.lineTo(horizontal ? rect.x + rect.w : p, horizontal ? p : rect.y + rect.h);
    ctx.stroke();
  };
  if (grid.minor) ticks.gridMinor.forEach(line);
  if (grid.major) ticks.major.forEach(line);
  ctx.restore();
}

export function drawValueAxis(
  ctx: CanvasRenderingContext2D,
  rect: Rect,
  domain: [number, number],
  caption: string,
  ink: string,
  muted: string,
) {
  const t = rect.t ?? LEGACY_TEXT;
  const side = axisSide("y");
  const ticks: TickSet | null = side ? axisTicks(domain, side, fmt) : null;
  const major = ticks ? ticks.major : niceTicks(domain[0], domain[1]);
  recordAxis("y", domain, major);
  const frac = axisFrac("y", domain);
  const at = (v: number) => rect.y + rect.h - frac(v) * rect.h;
  if (side?.grid && ticks) drawGrid(ctx, rect, side.grid, ticks, at, true);
  ctx.font = figureFont(t.tick);
  ctx.strokeStyle = muted;
  ctx.fillStyle = muted;
  ctx.textAlign = "right";
  ctx.textBaseline = "middle";
  const written = keptLabels(major.map(at), t.tick); // numbers that would touch are thinned, as the export's are
  major.forEach((v, i) => {
    const sy = at(v);
    if (axisLineShown("left")) {
      ctx.beginPath();
      ctx.moveTo(rect.x - 4, sy);
      ctx.lineTo(rect.x, sy);
      ctx.stroke();
    }
    if (written[i]) ctx.fillText(ticks ? ticks.labels[i] : fmt(v), rect.x - 7, sy);
  });
  for (const v of ticks?.minor ?? []) {
    const sy = at(v);
    ctx.beginPath();
    ctx.moveTo(rect.x - 2, sy);
    ctx.lineTo(rect.x, sy);
    ctx.stroke();
  }
  const tickW = Math.max(0, ...major.map((v, i) => (written[i] && typeof ctx.measureText === "function" ? (ctx.measureText(ticks ? ticks.labels[i] : fmt(v))?.width ?? 0) : 0)));
  ctx.fillStyle = ink;
  ctx.font = figureFont(t.title, side?.titleStyle);
  drawYTitle(ctx, rect, yTitleX(t), t.title, tickW, axisCaption(side, caption));
}

export function drawNumericXAxis(
  ctx: CanvasRenderingContext2D,
  rect: Rect,
  domain: [number, number],
  caption: string,
  ink: string,
  muted: string,
) {
  const t = rect.t ?? LEGACY_TEXT;
  const side = axisSide("x");
  const ticks: TickSet | null = side ? axisTicks(domain, side, fmt) : null;
  const major = ticks ? ticks.major : niceTicks(domain[0], domain[1]);
  recordAxis("x", domain, major);
  const frac = axisFrac("x", domain);
  const at = (v: number) => rect.x + frac(v) * rect.w;
  if (side?.grid && ticks) drawGrid(ctx, rect, side.grid, ticks, at, false);
  ctx.font = figureFont(t.tick);
  ctx.fillStyle = muted;
  ctx.strokeStyle = muted;
  ctx.textAlign = "center";
  ctx.textBaseline = "top";
  major.forEach((v, i) => {
    const sx = at(v);
    if (axisLineShown("bottom")) {
      ctx.beginPath();
      ctx.moveTo(sx, rect.y + rect.h);
      ctx.lineTo(sx, rect.y + rect.h + 4);
      ctx.stroke();
    }
    ctx.fillText(ticks ? ticks.labels[i] : fmt(v), sx, rect.y + rect.h + 6);
  });
  for (const v of ticks?.minor ?? []) {
    const sx = at(v);
    ctx.beginPath();
    ctx.moveTo(sx, rect.y + rect.h);
    ctx.lineTo(sx, rect.y + rect.h + 2);
    ctx.stroke();
  }
  ctx.fillStyle = ink;
  ctx.font = figureFont(t.title, side?.titleStyle);
  drawXTitle(ctx, axisCaption(side, caption), rect.x + rect.w / 2, rect.y + rect.h + xTitleDy(t), t.title);
}

/** The page's typed title for an axis whose painter draws no caption of its own: the group axis of a half / split violin,
 *  a paired and a vertical lollipop plot (X), and the row names of a ridgeline and a horizontal lollipop (Y). Every other
 *  axis is captioned by the drawers above or by `drawCategoryAxis`, which take the typed title themselves. */
export function drawUncaptionedTitles(ctx: CanvasRenderingContext2D, rect: Rect, mode: string, horizontal: boolean, ink: string): void {
  const t = rect.t ?? LEGACY_TEXT;
  const x = axisSide("x");
  const y = axisSide("y");
  const bareX = mode === "sideviolin" || mode === "paired" || (mode === "lollipop" && !horizontal);
  const bareY = mode === "ridgeline" || (mode === "lollipop" && horizontal);
  ctx.save();
  ctx.fillStyle = ink;
  if (bareX && x?.title) {
    ctx.font = figureFont(t.title, x.titleStyle);
    ctx.textAlign = "center";
    ctx.textBaseline = "top";
    drawXTitle(ctx, x.title, rect.x + rect.w / 2, rect.y + rect.h + xTitleDy(t), t.title);
  }
  if (bareY && y?.title) {
    ctx.font = figureFont(t.title, y.titleStyle);
    drawYTitle(ctx, rect, yTitleX(t), t.title, 0, y.title);
  }
  ctx.restore();
}
