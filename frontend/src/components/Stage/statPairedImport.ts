// The paired plot of an imported dots-plus-a-line-per-row page (`lib/statPairedLook`, F-1236): its markers in the columns' own shapes, sizes
// and colours, the connecting line, and the legend key. Split out of `statRenderDist3.ts`. Sizes are shares of the plot width (`rel`), so the
// page keeps its proportions at any window size; the export twin is `calc/figure_paired_look.py`.

import type { PairedImportLook, PairedShape } from "../../lib/statPairedLook";
import { legendCtxFont, legendRowPitch } from "./statLegendFont";
import { legendSpot } from "./statLegendSpot";
import type { Rect } from "./statRender";

const MIN_MARK_PX = 3;
const MIN_LINE_PX = 0.75;

/** The marker `shape` of diameter `d` centred at (`x`, `y`) as the current path. */
export function markPath(ctx: CanvasRenderingContext2D, shape: PairedShape, x: number, y: number, d: number): void {
  const r = d / 2;
  ctx.beginPath();
  if (shape === "circle") ctx.arc(x, y, r, 0, 2 * Math.PI);
  else if (shape === "square") ctx.rect(x - r, y - r, d, d);
  else if (shape === "diamond") {
    const h = r * Math.SQRT2; // the export's marker: a square turned 45 degrees (matplotlib "D")
    ctx.moveTo(x, y - h);
    ctx.lineTo(x + h, y);
    ctx.lineTo(x, y + h);
    ctx.lineTo(x - h, y);
    ctx.closePath();
  } else {
    const up = shape === "triangle" ? -1 : 1; // apex up (y grows down) or down; the base spans the marker's width
    ctx.moveTo(x, y + up * r);
    ctx.lineTo(x + r, y - up * r);
    ctx.lineTo(x - r, y - up * r);
    ctx.closePath();
  }
}

/** The connecting line's colour and width in px on a plot `w` wide; null = the plot's own line. */
export function importedLine(imp: PairedImportLook | undefined, w: number): { color: string; width: number } | null {
  return imp?.line ? { color: imp.line.color, width: Math.max(MIN_LINE_PX, imp.line.rel * w) } : null;
}

/** Every column's markers, in its own shape, size and colour (`pts`: one point list per column, in px-mapped data). */
export function drawImportedMarks(ctx: CanvasRenderingContext2D, rect: Rect, imp: PairedImportLook, cols: readonly (readonly (readonly [number, number])[])[], sx: (v: number) => number, sy: (v: number) => number): void {
  cols.forEach((pts, k) => {
    const m = imp.marks[k] ?? imp.marks[imp.marks.length - 1];
    ctx.fillStyle = m.color;
    const d = Math.max(MIN_MARK_PX, m.rel * rect.w);
    for (const [x, y] of pts) {
      markPath(ctx, m.shape, sx(x), sy(y), d);
      ctx.fill();
    }
  });
}

/** The legend key: a thin frame round one row per column (the line through its marker, then the name), in a corner clear of the data. */
export function drawImportedKey(ctx: CanvasRenderingContext2D, rect: Rect, imp: PairedImportLook, ink: string, cloud: readonly (readonly [number, number])[]): void {
  if (!imp.key) return;
  const rows = imp.key.labels;
  ctx.save();
  ctx.font = legendCtxFont();
  ctx.textAlign = "left";
  ctx.textBaseline = "middle";
  const pitch = legendRowPitch();
  const widest = Math.max(0, ...rows.map((s) => ctx.measureText?.(s)?.width ?? 0));
  const sample = 26;
  const w = sample + 10 + widest + 10;
  const h = rows.length * pitch + 6;
  const spot = legendSpot(rect, rows.length, cloud);
  const left = Math.min(spot.x, rect.x + rect.w - 8 - w);
  const top = spot.y - pitch / 2 - 3;
  ctx.strokeStyle = ink;
  ctx.lineWidth = 1;
  ctx.strokeRect(left, top, w, h);
  const line = importedLine(imp, rect.w);
  rows.forEach((label, k) => {
    const y = top + 3 + pitch / 2 + k * pitch;
    const m = imp.marks[k] ?? imp.marks[imp.marks.length - 1];
    ctx.strokeStyle = line?.color ?? ink;
    ctx.lineWidth = line?.width ?? 1;
    ctx.beginPath();
    ctx.moveTo(left + 5, y);
    ctx.lineTo(left + 5 + sample, y);
    ctx.stroke();
    ctx.fillStyle = m.color;
    markPath(ctx, m.shape, left + 5 + sample / 2, y, Math.min(Math.max(MIN_MARK_PX, m.rel * rect.w), pitch * 0.8));
    ctx.fill();
    ctx.fillStyle = ink;
    ctx.fillText(label, left + sample + 12, y);
  });
  ctx.restore();
}
