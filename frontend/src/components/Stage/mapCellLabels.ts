// Cell-value labels on the 2-D map's heatmap (the option in the Inspector's
// "2-D map" card, `MapViewState.cellLabels`). Each cell prints its raw value in
// the ink that reads against the cell's colour, and a cell too small to hold the
// text is skipped. When the data is a lattice the cells are the MEASURED ones
// (`opts.native`, `lib/cellLabelsNative.ts`), not the regridded display grid. The rules (format, contrast, cutoff) live in
// `lib/cellLabels.ts`; the export draws the same labels
// (`calc/figure_cell_labels.py`).
import { cellLabelFits, contrastTextColor, formatCellValue } from "../../lib/cellLabels";
import { type CellLabelPaint, nativeCellSpots } from "../../lib/cellLabelsNative";
import { type CmapSpec, normalize, sampleColormap } from "../../lib/colormap";
import { stopsOf, type StepStops } from "../../lib/mapPageView";
import type { MapPayload } from "../../lib/mapdataFetch";
import { mapExtent } from "./mapPageDraw";
import { figureFont } from "../../lib/figureFont";

export const CELL_LABEL_FONT_PX = 10;

export function drawCellLabels(
  ctx: CanvasRenderingContext2D,
  p: MapPayload,
  rect: { x: number; y: number; w: number; h: number },
  opts: CellLabelPaint,
  lo: number,
  hi: number,
  logZ: boolean,
  cmap: CmapSpec,
): void {
  const nx = p.xAxis.length;
  const ny = p.yAxis.length;
  if (nx < 2 || ny < 2) return;
  if (opts.native) {
    drawNativeLabels(ctx, p, rect, opts, lo, hi, logZ, cmap, opts.native);
    return;
  }
  // Each cell is centred on its axis value, as the heatmap blit places it: with the data's own ends that is
  // one cell per index step; with a page's frame the cell is placed by its data position inside the frame.
  const framed = p.page?.frame != null;
  const e = mapExtent(p);
  const pitch = (axis: readonly number[]) => Math.abs(axis[axis.length - 1] - axis[0]) / (axis.length - 1);
  const cw = framed ? (pitch(p.xAxis) / Math.abs(e.xmax - e.xmin)) * rect.w : rect.w / (nx - 1);
  const ch = framed ? (pitch(p.yAxis) / Math.abs(e.ymax - e.ymin)) * rect.h : rect.h / (ny - 1);
  const cx = (i: number) => (framed ? rect.x + ((p.xAxis[i] - e.xmin) / (e.xmax - e.xmin)) * rect.w : rect.x + i * cw);
  const cy = (j: number) => (framed ? rect.y + rect.h - ((p.yAxis[j] - e.ymin) / (e.ymax - e.ymin)) * rect.h : rect.y + rect.h - j * ch);
  if (cw < CELL_LABEL_FONT_PX || ch < CELL_LABEL_FONT_PX * 1.2) return; // no label could fit: skip the sweep
  const stops = stopsOf(cmap);
  ctx.save();
  ctx.beginPath();
  ctx.rect(rect.x, rect.y, rect.w, rect.h);
  ctx.clip();
  ctx.font = figureFont(CELL_LABEL_FONT_PX);
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  for (let j = 0; j < ny; j++) {
    for (let i = 0; i < nx; i++) {
      const v = p.zGrid[j]?.[i];
      if (v == null || !Number.isFinite(v)) continue;
      const t = normalize(v, lo, hi, logZ);
      if (t == null) continue; // a gap, as in the heatmap
      const text = formatCellValue(v, opts.format, opts.precision);
      if (!cellLabelFits(cw, ch, text, CELL_LABEL_FONT_PX)) continue;
      const [r, g, b] = (stops as StepStops).colourAt?.(v, lo, hi) ?? sampleColormap(stops, t);
      ctx.fillStyle = contrastTextColor(r, g, b);
      ctx.fillText(text, cx(i), cy(j));
    }
  }
  ctx.restore();
}

/** The measured cells, each at the centre of the part of it the frame shows. */
function drawNativeLabels(
  ctx: CanvasRenderingContext2D,
  p: MapPayload,
  rect: { x: number; y: number; w: number; h: number },
  opts: CellLabelPaint,
  lo: number,
  hi: number,
  logZ: boolean,
  cmap: CmapSpec,
  native: NonNullable<CellLabelPaint["native"]>,
): void {
  const { xmin: x0, xmax: x1, ymin: y0, ymax: y1 } = mapExtent(p);
  const spots = nativeCellSpots(native, [x0, x1, y0, y1], [rect.w, rect.h], opts, CELL_LABEL_FONT_PX, p.page?.frame != null);
  if (!spots.length) return;
  const stops = stopsOf(cmap);
  ctx.save();
  ctx.beginPath();
  ctx.rect(rect.x, rect.y, rect.w, rect.h);
  ctx.clip();
  ctx.font = figureFont(CELL_LABEL_FONT_PX);
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  for (const s of spots) {
    const v = native.values[s.j][s.i] as number;
    const t = normalize(v, lo, hi, logZ);
    if (t == null) continue; // a gap, as in the heatmap
    const [r, g, b] = (stops as StepStops).colourAt?.(v, lo, hi) ?? sampleColormap(stops, t);
    ctx.fillStyle = contrastTextColor(r, g, b);
    ctx.fillText(s.text, rect.x + ((s.x - x0) / (x1 - x0)) * rect.w, rect.y + rect.h - ((s.y - y0) / (y1 - y0)) * rect.h);
  }
  ctx.restore();
}
