// A 2-D map's contours as its look draws them (`lib/mapLookContour.ts`): filled bands, lines (a width and dash of their own,
// minor / major / thick tiers, colour from one swatch, the ink or the palette) and labels. The levels are the resolved list
// the export draws too; a log colour scale contours log10(z) as the export does. Filled contours use the band edges
// matplotlib's `contourf` uses: a band between two levels takes the colour at its middle. Split out of `mapRender.ts`.

import type { CmapSpec } from "../../lib/colormap";
import { computeContours, ringToCanvas, type ContourLine, type Point } from "../../lib/contour";
import { type PaintLook, paintRgb } from "../../lib/mapLook";
import { hasFill, hasLinesOf, type ResolvedContours, tierWidth } from "../../lib/mapLookContour";
import type { MapPayload } from "../../lib/mapdataFetch";
import { contourClip, mapExtent } from "./mapPageDraw";
import { monoFont } from "./mapTextLayout";

type Rect = { x: number; y: number; w: number; h: number };

export interface ContourPaintCtx {
  cmap: CmapSpec;
  lo: number;
  hi: number;
  logZ: boolean;
  paint: PaintLook | null;
  ink: string;
}

const css = (c: readonly number[]): string => `rgb(${c[0]}, ${c[1]}, ${c[2]})`;

/** The point of the longest ring that sits nearest its middle: where a label goes. */
function labelSpot(lines: readonly ContourLine[], px: (r: Point[]) => Point[]): Point | null {
  let best: Point[] = [];
  for (const l of lines) for (const r of l.rings) { const q = px(r); if (q.length > best.length) best = q; }
  return best.length >= 8 ? best[Math.floor(best.length / 2)] : null;
}

/** The quads between four finite samples, as one path: matplotlib draws no contour in a quad with a missing corner, and
 *  d3-contour closes its rings along the gap instead. Clipping to this path leaves exactly what the export draws; null
 *  when the grid has no gap (nothing to cut). */
function validQuads(grid: (number | null)[][], p: MapPayload, rect: Rect): Path2D | null {
  const ny = grid.length;
  const nx = p.xAxis.length;
  const ok = (i: number, j: number) => grid[j]?.[i] != null && grid[j][i] === grid[j][i];
  let gap = false;
  for (let j = 0; j < ny && !gap; j++) for (let i = 0; i < nx; i++) if (!ok(i, j)) { gap = true; break; }
  if (!gap) return null;
  const e = mapExtent(p);
  const px = (v: number) => rect.x + ((v - e.xmin) / (e.xmax - e.xmin || 1)) * rect.w;
  const py = (v: number) => rect.y + rect.h - ((v - e.ymin) / (e.ymax - e.ymin || 1)) * rect.h;
  const path = new Path2D();
  for (let j = 0; j + 1 < ny; j++) {
    let start = -1;
    for (let i = 0; i <= nx - 1; i++) {
      const good = i < nx - 1 && ok(i, j) && ok(i + 1, j) && ok(i, j + 1) && ok(i + 1, j + 1);
      if (good && start < 0) start = i;
      if (!good && start >= 0) {
        const [x0, x1, y0, y1] = [px(p.xAxis[start]), px(p.xAxis[i]), py(p.yAxis[j]), py(p.yAxis[j + 1])];
        path.rect(Math.min(x0, x1), Math.min(y0, y1), Math.abs(x1 - x0), Math.abs(y1 - y0));
        start = -1;
      }
    }
  }
  return path;
}

function bandPath(ctx: CanvasRenderingContext2D, line: ContourLine, p: MapPayload, rect: Rect): void {
  ctx.beginPath();
  for (const ring of line.rings) {
    const q = ringToCanvas(ring, p.xAxis, p.yAxis, rect, mapExtent(p));
    if (q.length < 3) continue;
    ctx.moveTo(q[0][0], q[0][1]);
    for (let k = 1; k < q.length; k++) ctx.lineTo(q[k][0], q[k][1]);
    ctx.closePath();
  }
}

export function drawLookContours(ctx: CanvasRenderingContext2D, p: MapPayload, rect: Rect, spec: ResolvedContours, c: ContourPaintCtx): void {
  const fills = hasFill(spec.kind);
  const lines = hasLinesOf(spec.kind);
  if (!fills && !lines) return;
  const L = c.logZ ? spec.levels.map(Math.log10) : spec.levels;
  const grid = c.logZ ? p.zGrid.map((row) => row.map((v) => (v != null && v > 0 ? Math.log10(v) : null))) : p.zGrid;
  const found = computeContours(p.xAxis, p.yAxis, grid, L);
  const keep = contourClip(p, rect);
  const ext = mapExtent(p);
  const quads = validQuads(grid, p, rect);
  const toPx = (r: Point[]): Point[] => ringToCanvas(r, p.xAxis, p.yAxis, rect, ext);
  const at = (v: number) => paintRgb(v, c.lo, c.hi, c.logZ, c.cmap, c.paint);

  if (fills) {
    // painted on a layer of its own: the region above the top level is cleared again, as contourf leaves it blank
    const layer = document.createElement("canvas");
    layer.width = ctx.canvas.width;
    layer.height = ctx.canvas.height;
    const lc = layer.getContext("2d");
    if (lc) {
      lc.setTransform(ctx.getTransform());
      lc.beginPath();
      lc.rect(keep.x, keep.y, keep.w, keep.h);
      lc.clip();
      if (quads) lc.clip(quads);
      for (let k = 0; k < found.length - 1; k++) {
        const mid = c.logZ ? 10 ** ((Math.log10(spec.levels[k]) + Math.log10(spec.levels[k + 1])) / 2) : (spec.levels[k] + spec.levels[k + 1]) / 2;
        const rgb = at(mid);
        if (!rgb) continue;
        lc.fillStyle = css(rgb);
        bandPath(lc, found[k], p, rect);
        lc.fill("evenodd");
      }
      lc.globalCompositeOperation = "destination-out";
      bandPath(lc, found[found.length - 1], p, rect);
      lc.fill("evenodd");
      ctx.save();
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.drawImage(layer, 0, 0);
      ctx.restore();
    }
  }

  if (!lines) return;
  ctx.save();
  ctx.beginPath();
  ctx.rect(keep.x, keep.y, keep.w, keep.h);
  ctx.clip();
  if (quads) ctx.clip(quads);
  ctx.lineJoin = "round";
  ctx.lineCap = "butt";
  found.forEach((line, i) => {
    const rgb = spec.colour ? null : spec.palette ? at(spec.levels[i]) : null;
    ctx.strokeStyle = spec.colour ?? (rgb ? css(rgb) : c.ink);
    ctx.lineWidth = tierWidth(spec.width, spec.tiers[i]);
    ctx.setLineDash(spec.dash ?? []);
    for (const ring of line.rings) {
      const q = toPx(ring);
      if (q.length < 2) continue;
      ctx.beginPath();
      ctx.moveTo(q[0][0], q[0][1]);
      for (let k = 1; k < q.length; k++) ctx.lineTo(q[k][0], q[k][1]);
      ctx.stroke();
    }
  });
  ctx.setLineDash([]);
  if (spec.labels) {
    const lab = spec.labels;
    ctx.font = monoFont(lab.sizePx);
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    found.forEach((line, i) => {
      const text = lab.texts[i];
      if (!text) return;
      const spot = labelSpot([line], toPx);
      if (!spot) return;
      const colour = lab.colour ?? spec.colour ?? (spec.palette && at(spec.levels[i]) ? css(at(spec.levels[i]) as number[]) : c.ink);
      ctx.lineWidth = 3;
      ctx.strokeStyle = "rgba(255,255,255,0.75)";
      ctx.strokeText(text, spot[0], spot[1]);
      ctx.fillStyle = colour;
      ctx.fillText(text, spot[0], spot[1]);
    });
  }
  ctx.restore();
}
