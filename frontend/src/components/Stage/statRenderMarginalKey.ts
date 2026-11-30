// The marginal plot's corner key (plan item 20): the cell above the right strip, which the
// 3 x 3 grid leaves empty, says what the opt-in encodings mean — the group names (a coloured
// dot each), the colour column's range as a gradient bar and the size column's marks. What it
// says is `marginalGeometry(wire).key` (pinned by `wire/stat_dist2_options.json`); the export's
// twin is `calc/figure_dist2_key.py`. Lazy only (the Stat Stage).

import { colormap } from "../../lib/colormap";
import type { MarginalKey } from "../../lib/statMarginal";
import { keyCtxFont } from "./statLegendFont";
import type { Rect } from "./statRender";

const num = (v: number) => String(Number(v.toPrecision(3)));

export function drawMarginalKey(
  ctx: CanvasRenderingContext2D,
  cell: Rect,
  key: MarginalKey,
  groupColor: (id: number) => string,
  ink: string,
  muted: string,
) {
  ctx.save();
  ctx.beginPath();
  ctx.rect(cell.x, cell.y, cell.w, cell.h);
  ctx.clip();
  const { font, row: ROW, scale: K } = keyCtxFont(); // the legend font (9 px mono, 11 px rows with none); K scales the fixed offsets
  ctx.font = font;
  ctx.textBaseline = "middle";
  ctx.textAlign = "left";
  const pad = 4;
  const g = key.groups ?? key.color_levels; // a categorical colour column is listed like groups
  if (g) {
    // its column name heads the list when the cell has the room (else the rows win)
    const head = key.color_levels?.label && ROW * (g.ids.length + (g.more ? 1 : 0) + 1) <= cell.h ? 1 : 0;
    if (head) {
      ctx.fillStyle = muted;
      ctx.fillText(key.color_levels!.label, cell.x + pad, cell.y + ROW * 0.5);
    }
    g.ids.forEach((id, i) => {
      const y = cell.y + ROW * (i + head + 0.5);
      ctx.fillStyle = groupColor(id);
      ctx.beginPath();
      ctx.arc(cell.x + pad + 3, y, 3, 0, 2 * Math.PI);
      ctx.fill();
      ctx.fillStyle = ink;
      ctx.fillText(g.labels[i], cell.x + pad + 10, y);
    });
    if (g.more) {
      ctx.fillStyle = muted;
      ctx.fillText(`+ ${g.more} more`, cell.x + pad + 10, cell.y + ROW * (g.ids.length + head + 0.5));
    }
  }
  if (key.color) {
    const c = key.color;
    const x0 = cell.x + pad;
    const w = cell.w - 2 * pad;
    const y0 = cell.y + cell.h * 0.3;
    const bar = 7 * K;
    const steps = 32;
    for (let i = 0; i < steps; i++) {
      const [r, g, b] = colormap("viridis", i / (steps - 1));
      ctx.fillStyle = `rgb(${r}, ${g}, ${b})`;
      ctx.fillRect(x0 + (w * i) / steps, y0, w / steps + 0.5, bar);
    }
    ctx.fillStyle = muted;
    ctx.textAlign = "left";
    ctx.fillText(num(c.lo), x0, y0 + bar + 6 * K);
    ctx.textAlign = "right";
    ctx.fillText(num(c.hi), x0 + w, y0 + bar + 6 * K);
    ctx.textAlign = "center";
    if (c.label) {
      ctx.fillStyle = ink;
      ctx.fillText(c.label, x0 + w / 2, y0 - 5 * K);
    }
  }
  if (key.size) {
    const s = key.size;
    ctx.textAlign = "left";
    let x = cell.x + pad;
    const y = cell.y + cell.h - 9 * K;
    if (s.label) {
      ctx.fillStyle = ink;
      ctx.fillText(s.label, x, y - 14 * K);
    }
    if (s.labels) {
      // categorical: one named row per level, dot = that level's size. The dots share one column wide enough for the
      // largest, so no dot reaches its own label (the export's legend keeps a handle column the same way).
      const col = Math.max(...s.marks.map(([, d]) => d)) / 2;
      const pitch = Math.max(ROW, 2 * col + 1); // and the rows are far enough apart that neighbouring dots do not touch
      s.marks.forEach(([, d], i) => {
        const ry = cell.y + cell.h - pitch * (s.marks.length - i + (s.more ? 1 : 0)) - (s.label ? 12 * K : 0);
        ctx.fillStyle = muted;
        ctx.beginPath();
        ctx.arc(x + col, ry, d / 2, 0, 2 * Math.PI);
        ctx.fill();
        ctx.fillStyle = ink;
        ctx.fillText(s.labels![i], x + 2 * col + 3, ry);
      });
      if (s.more) {
        ctx.fillStyle = muted;
        ctx.fillText(`+ ${s.more} more`, x + 2 * col + 3, cell.y + cell.h - pitch / 2);
      }
    }
    for (const [v, d] of s.labels ? [] : s.marks) {
      ctx.fillStyle = muted;
      ctx.beginPath();
      ctx.arc(x + d / 2, y, d / 2, 0, 2 * Math.PI);
      ctx.fill();
      ctx.fillStyle = ink;
      ctx.fillText(num(v), x + d + 2, y);
      x += d + 4 + ctx.measureText(num(v)).width + 4;
    }
  }
  ctx.restore();
}
