// A 2-D map's contours as its look draws them (`lib/mapLookContour.ts`): filled bands (the data's own lowest and highest
// value close the first and last band, so nothing with data is left blank), lines (a width, dash and tier each, colour from
// one swatch, the ink or the palette) and labels cut into their line. The levels are the resolved list the export draws
// too; a log colour scale contours log10(z) as the export does. A band between two edges takes the colour at its middle
// (matplotlib's filled contour). No contour is drawn through a gap of missing cells or along the grid's border, as in the
// export (`lib/contourSegments.ts`). Split out of `mapRender.ts`.

import type { CmapSpec, RGB } from "../../lib/colormap";
import { computeContours, ringToCanvas, type ContourLine, type Point } from "../../lib/contour";
import { keepContourPieces } from "../../lib/contourSegments";
import { type PaintLook, paintRgb } from "../../lib/mapLook";
import { hasFill, hasLinesOf, type ResolvedContours, tierWidth } from "../../lib/mapLookContour";
import type { MapPayload } from "../../lib/mapdataFetch";
import { contourClip, mapExtent } from "./mapPageDraw";
import { figureFont } from "./mapTextLayout";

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
const logOf = (v: number, log: boolean): number => (log ? Math.log10(v) : v);

/** The colour of each filled band (its middle, as `contourf` colours it), null = none; empty when the spec fills nothing. */
export function bandColours(spec: ResolvedContours, c: Pick<ContourPaintCtx, "cmap" | "lo" | "hi" | "logZ" | "paint">): (RGB | null)[] {
  const e = spec.fill;
  if (!e) return [];
  return e.slice(0, -1).map((a, k) => paintRgb(c.logZ ? 10 ** ((Math.log10(a) + Math.log10(e[k + 1])) / 2) : (a + e[k + 1]) / 2, c.lo, c.hi, c.logZ, c.cmap, c.paint));
}

/** The quads between four samples with data, as one path (null when the grid has no gap): a fill is cut to them. */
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

/** The point at arc length `s` along a polyline, and the direction there. */
function along(q: Point[], cum: number[], s: number): { at: Point; angle: number } {
  let k = 1;
  while (k < cum.length - 1 && cum[k] < s) k++;
  const [a, b] = [q[k - 1], q[k]];
  const t = cum[k] === cum[k - 1] ? 0 : (s - cum[k - 1]) / (cum[k] - cum[k - 1]);
  return { at: [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t], angle: Math.atan2(b[1] - a[1], b[0] - a[0]) };
}

interface Piece {
  level: number;
  q: Point[];
  cum: number[];
  label?: { at: Point; angle: number; w: number; h: number };
}

export function drawLookContours(ctx: CanvasRenderingContext2D, p: MapPayload, rect: Rect, spec: ResolvedContours, c: ContourPaintCtx): void {
  const fills = hasFill(spec.kind);
  const lines = hasLinesOf(spec.kind);
  if (!fills && !lines) return;
  const grid = c.logZ ? p.zGrid.map((row) => row.map((v) => (v != null && v > 0 ? Math.log10(v) : null))) : p.zGrid;
  const keep = contourClip(p, rect);
  const ext = mapExtent(p);
  const toPx = (r: Point[]): Point[] => ringToCanvas(r, p.xAxis, p.yAxis, rect, ext);
  const at = (v: number) => paintRgb(v, c.lo, c.hi, c.logZ, c.cmap, c.paint);

  if (fills && spec.fill) {
    const found = computeContours(p.xAxis, p.yAxis, grid, spec.fill.map((v) => logOf(v, c.logZ)));
    const colours = bandColours(spec, c);
    const quads = validQuads(grid, p, rect);
    // painted on a layer of its own: the region above the top edge is cleared again, as contourf leaves it blank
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
      colours.forEach((rgb, k) => {
        if (!rgb) return;
        lc.fillStyle = css(rgb);
        bandPath(lc, found[k], p, rect);
        lc.fill("evenodd");
      });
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
  const found = computeContours(p.xAxis, p.yAxis, grid, spec.levels.map((v) => logOf(v, c.logZ)));
  const lab = spec.labels;
  ctx.save();
  ctx.beginPath();
  ctx.rect(keep.x, keep.y, keep.w, keep.h);
  ctx.clip();
  ctx.lineJoin = "round";
  ctx.lineCap = "butt";
  ctx.globalAlpha = spec.alpha;
  if (lab) ctx.font = figureFont(lab.sizePx);
  const pieces: Piece[] = [];
  found.forEach((line, i) => {
    for (const piece of keepContourPieces(line.rings, p.xAxis, p.yAxis, grid)) {
      const q = toPx(piece);
      if (q.length < 2) continue;
      const cum = [0];
      for (let k = 1; k < q.length; k++) cum.push(cum[k - 1] + Math.hypot(q[k][0] - q[k - 1][0], q[k][1] - q[k - 1][1]));
      const pc: Piece = { level: i, q, cum };
      const text = lab?.texts[i];
      if (lab && text) {
        const w = ctx.measureText(text).width;
        const total = cum[cum.length - 1];
        // matplotlib's rule: a line takes a label when it is longer than about 1.2 times the text
        if (total > 1.2 * w + 6) {
          const mid = along(q, cum, total / 2);
          const a = along(q, cum, Math.max(0, total / 2 - w / 2)).at;
          const b = along(q, cum, Math.min(total, total / 2 + w / 2)).at;
          let angle = Math.atan2(b[1] - a[1], b[0] - a[0]);
          if (angle > Math.PI / 2) angle -= Math.PI;
          else if (angle <= -Math.PI / 2) angle += Math.PI;
          pc.label = { at: mid.at, angle, w: w + 6, h: lab.sizePx + 2 };
        }
      }
      pieces.push(pc);
    }
  });
  for (const pc of pieces) {
    const i = pc.level;
    const rgb = spec.colour ? null : spec.palette ? at(spec.levels[i]) : null;
    ctx.strokeStyle = spec.colour ?? (rgb ? css(rgb) : c.ink);
    ctx.lineWidth = tierWidth(spec.width, spec.tiers[i]);
    ctx.setLineDash(spec.dashes[i] ?? []);
    ctx.save();
    if (pc.label) {
      // the line is cut under its own label: clip to everything but the label's (rotated) box
      const { at: m, angle, w, h } = pc.label;
      const cos = Math.cos(angle);
      const sin = Math.sin(angle);
      const corner = (x: number, y: number): Point => [m[0] + x * cos - y * sin, m[1] + x * sin + y * cos];
      const [c1, c2, c3, c4] = [corner(-w / 2, -h / 2), corner(w / 2, -h / 2), corner(w / 2, h / 2), corner(-w / 2, h / 2)];
      ctx.beginPath();
      ctx.rect(keep.x, keep.y, keep.w, keep.h);
      ctx.moveTo(c1[0], c1[1]);
      ctx.lineTo(c2[0], c2[1]);
      ctx.lineTo(c3[0], c3[1]);
      ctx.lineTo(c4[0], c4[1]);
      ctx.closePath();
      ctx.clip("evenodd");
    }
    ctx.beginPath();
    ctx.moveTo(pc.q[0][0], pc.q[0][1]);
    for (let k = 1; k < pc.q.length; k++) ctx.lineTo(pc.q[k][0], pc.q[k][1]);
    ctx.stroke();
    ctx.restore();
  }
  ctx.setLineDash([]);
  if (lab) {
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    for (const pc of pieces) {
      if (!pc.label) continue;
      const i = pc.level;
      const rgb = at(spec.levels[i]);
      ctx.fillStyle = lab.colour ?? spec.colour ?? (spec.palette && rgb ? css(rgb) : c.ink);
      ctx.save();
      ctx.translate(pc.label.at[0], pc.label.at[1]);
      ctx.rotate(pc.label.angle);
      ctx.fillText(lab.texts[i], 0, 0);
      ctx.restore();
    }
  }
  ctx.restore();
}
