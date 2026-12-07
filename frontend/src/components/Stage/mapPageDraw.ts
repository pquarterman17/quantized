// What an imported Origin heat-map page adds to the map canvas (`lib/mapPageView.ts`): the page's
// axis ends and direction, its tick steps and its notes. Split out of `mapRender.ts` (module ceiling).
// With no `payload.page` every function here returns what the canvas always did.

import type { MapPayload } from "../../lib/mapdataFetch";
import { niceTicks } from "../../lib/niceTicks";
import { pageTicks } from "../../lib/mapPageView";
import { figureFont } from "../../lib/figureFont";

type Rect = { x: number; y: number; w: number; h: number };

/** The axis ends the canvas maps onto its plot rectangle: left, right, bottom, top. The page's frame when it has one
 *  (a reversed axis has bottom > top), else the first and last grid values, which is where the cell CENTRES end. */
export function mapExtent(p: MapPayload): { xmin: number; xmax: number; ymin: number; ymax: number } {
  const f = p.page?.frame;
  if (f) return { xmin: f[0], xmax: f[1], ymin: f[2], ymax: f[3] };
  return { xmin: p.xAxis[0], xmax: p.xAxis[p.xAxis.length - 1], ymin: p.yAxis[0], ymax: p.yAxis[p.yAxis.length - 1] };
}

/** The axis ends as ascending `[lo, hi]` pairs (a tool that clamps to the map's edge wants them sorted). */
export function extentRanges(p: MapPayload): [[number, number], [number, number]] {
  const { xmin, xmax, ymin, ymax } = mapExtent(p);
  return [[Math.min(xmin, xmax), Math.max(xmin, xmax)], [Math.min(ymin, ymax), Math.max(ymin, ymax)]];
}

/** Where contour lines may be drawn: the plot rectangle, or with a page's frame the part of it the data's centres span
 *  (d3-contour's rings overshoot the grid by half a cell, which a frame reaching the cells' outer edges would show as
 *  fans at the corners; the export's contour stays inside the data too). */
export function contourClip(p: MapPayload, rect: Rect): Rect {
  if (!p.page?.frame) return rect;
  const { xmin, xmax, ymin, ymax } = mapExtent(p);
  const px = (v: number) => rect.x + ((v - xmin) / (xmax - xmin)) * rect.w;
  const py = (v: number) => rect.y + ((ymax - v) / (ymax - ymin)) * rect.h;
  const xa = px(p.xAxis[0]);
  const xb = px(p.xAxis[p.xAxis.length - 1]);
  const ya = py(p.yAxis[0]);
  const yb = py(p.yAxis[p.yAxis.length - 1]);
  return { x: Math.min(xa, xb), y: Math.min(ya, yb), w: Math.abs(xb - xa), h: Math.abs(yb - ya) };
}

/** Index of the grid value nearest to data `v` on a uniform axis (the cell the pointer is over). */
export function nearestIndex(axis: readonly number[], v: number): number {
  const n = axis.length;
  const span = axis[n - 1] - axis[0];
  return n < 2 || span === 0 ? 0 : Math.max(0, Math.min(n - 1, Math.round(((v - axis[0]) / span) * (n - 1))));
}

/** Where the offscreen cell image is blitted, and whether either direction is mirrored. Each texel is centred on its
 *  axis value, so the image overhangs the first and last centre by half a cell; the frame's rectangle clips it. */
export function imageBox(p: MapPayload, rect: Rect): { x: number; y: number; w: number; h: number; flipX: boolean; flipY: boolean } {
  const { xmin, xmax, ymin, ymax } = mapExtent(p);
  const nx = p.xAxis.length;
  const ny = p.yAxis.length;
  const dx = nx > 1 ? (p.xAxis[nx - 1] - p.xAxis[0]) / (nx - 1) : 0;
  const dy = ny > 1 ? (p.yAxis[ny - 1] - p.yAxis[0]) / (ny - 1) : 0;
  const px = (v: number) => rect.x + ((v - xmin) / (xmax - xmin)) * rect.w;
  const py = (v: number) => rect.y + ((ymax - v) / (ymax - ymin)) * rect.h;
  const x0 = px(p.xAxis[0] - dx / 2);
  const x1 = px(p.xAxis[nx - 1] + dx / 2);
  const yTop = py(p.yAxis[ny - 1] + dy / 2); // the image's first row is the highest y
  const yBot = py(p.yAxis[0] - dy / 2);
  return { x: Math.min(x0, x1), y: Math.min(yTop, yBot), w: Math.abs(x1 - x0), h: Math.abs(yBot - yTop), flipX: x1 < x0, flipY: yBot < yTop };
}

/** Tick values of an axis spanning [lo, hi]: the page's increment when it has one, the round ticks otherwise. */
export function axisTicks(p: MapPayload, axis: 0 | 1, lo: number, hi: number): number[] {
  return pageTicks(lo, hi, p.page?.steps[axis] ?? null) ?? niceTicks(Math.min(lo, hi), Math.max(lo, hi));
}

/** The page's own text objects, the box's top-left corner at the data position, clipped to the frame. The size follows
 *  the cell so a note keeps to its cell (Origin sizes them in points on a page this canvas does not have). */
export function drawPageNotes(ctx: CanvasRenderingContext2D, p: MapPayload, rect: Rect, inkAt: (x: number, y: number) => string): void {
  const notes = p.page?.notes;
  if (!notes?.length) return;
  const { xmin, xmax, ymin, ymax } = mapExtent(p);
  const cell = Math.min((rect.w / Math.abs(xmax - xmin)) * Math.abs(p.xAxis[1] - p.xAxis[0] || 1), (rect.h / Math.abs(ymax - ymin)) * Math.abs(p.yAxis[1] - p.yAxis[0] || 1));
  const size = Math.max(9, Math.min(22, Math.round(cell * 0.3)));
  ctx.save();
  ctx.beginPath();
  ctx.rect(rect.x, rect.y, rect.w, rect.h);
  ctx.clip();
  ctx.font = figureFont(size);
  ctx.textAlign = "left";
  ctx.textBaseline = "top";
  for (const n of notes) {
    ctx.fillStyle = inkAt(n.x, n.y); // the ink that reads on the colour under the note
    ctx.fillText(n.text, rect.x + ((n.x - xmin) / (xmax - xmin)) * rect.w, rect.y + ((ymax - n.y) / (ymax - ymin)) * rect.h);
  }
  ctx.restore();
}
