// The Pareto table's header row: the category names, each shown whole (twin of `calc/figure_pareto_table.py`).
//
// The table puts one column under every bar, so a name has the bar's slot to itself. A name wider than the slot used to be
// cut to an ellipsis; it is now fitted by the shared category-label rule (`lib/statLabelFit.fitCategoryLabels`): upright when
// every name fits, else broken at its word breaks (three lines at most), else the same at a smaller size, else turned
// (45 degrees, 90 when the slot is too narrow for that). No name is dropped: every column keeps its own. Lazy only.

import { fitCategoryLabels, wrapToWidth } from "../../lib/statLabelFit";
import { figureFont } from "../../lib/niceTicks";
import { labelWidth } from "./statLabelMetrics";

/** Share of a slot a name may fill (neighbouring names would touch at 100 %). */
const SLOT_SHARE = 0.94;
const LINE = 11; // px per 10 px text line (the shared category axis' line height)

export interface TableHead {
  rotation: number;
  /** Share of the tick font the names are drawn at. */
  scale: number;
  /** One entry per category: its lines (one, unless wrapped). */
  lines: string[][];
  /** Height of the header row, px (never under one plain table row `rowH`). */
  depth: number;
}

/** The header of a table of `labels` whose columns are `pitch` px wide, at tick size `tick` px; `rowH` is one table row. */
export function paretoTableHead(labels: readonly string[], pitch: number, tick: number, rowH: number): TableHead {
  const g = tick / 10;
  const measure = (s: string) => labelWidth(s) * g;
  const line = Math.round(LINE * g);
  const slot = pitch * SLOT_SHARE;
  const fit = fitCategoryLabels(labels, 0, false, measure, slot, line);
  if (fit.rotation) {
    const theta = (fit.rotation * Math.PI) / 180;
    const widest = Math.max(0, ...labels.map(measure));
    return { rotation: fit.rotation, scale: 1, lines: labels.map((s) => [s]), depth: Math.max(rowH, Math.ceil(widest * Math.sin(theta) + line * Math.cos(theta)) + 4) };
  }
  if (!fit.wrap) return { rotation: 0, scale: 1, lines: labels.map((s) => [s]), depth: rowH };
  const lines = labels.map((s) => wrapToWidth(s, measure, slot / fit.scale) ?? [s]);
  const n = Math.max(...lines.map((l) => l.length));
  return { rotation: 0, scale: fit.scale, lines, depth: Math.max(rowH, Math.round(n * line * fit.scale) + 3) };
}

/** Draw the header with its top at `top`; `sx(k)` is column k's centre. Rotated names end on the row below, as the axis' do. */
export function drawTableHead(
  ctx: CanvasRenderingContext2D, head: TableHead, top: number, tick: number, sx: (k: number) => number, color: string,
) {
  ctx.fillStyle = color;
  ctx.font = figureFont(tick * head.scale);
  const lineH = Math.round(LINE * (tick / 10) * head.scale);
  head.lines.forEach((ls, k) => {
    if (head.rotation) {
      ctx.save();
      ctx.translate(sx(k), top + head.depth - 2);
      ctx.rotate((-head.rotation * Math.PI) / 180);
      ctx.textAlign = "right";
      ctx.textBaseline = "middle";
      ctx.fillText(ls[0], 0, 0);
      ctx.restore();
      return;
    }
    ctx.textAlign = "center";
    ctx.textBaseline = "top";
    ls.forEach((s, i) => ctx.fillText(s, sx(k), top + i * lineH));
  });
}
