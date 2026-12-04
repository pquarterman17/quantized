// The radar chart's Canvas2D painter: pure (ctx + model in, pixels out), shared by the focused stage and a background window.
// The geometry (`lib/radarOptions`, `lib/radarModel`) is the one the export is sent (`radarWire`); only the layout in pixels is this
// file's: room round the polygon for the spoke names (wrapped, never cut), the title above, the legend at the right, the note below.

import { dashOf } from "../../lib/dashList";
import { monoFont, textSizes } from "../../lib/niceTicks";
import { polarLineWidth } from "../../lib/polar";
import { drawPolarMarker } from "../../lib/polarMarks";
import { wrapName, radarRuns } from "../../lib/radarOptions";
import type { RadarModel } from "../../lib/radarModel";
import { seriesColor } from "../../lib/uplotOpts";
import type { PolarCurveStyle } from "./PolarStageCore";

export interface RadarCurveStyle extends PolarCurveStyle {
  /** "under" = the polygon is filled (the same translucency as an area). */
  fill?: "none" | "under" | { vs: number };
}

export interface RadarLayout { cx: number; cy: number; R: number }

/** Fill translucency: the screen's area fill (`uplotFill.ts`), as the export's `_FILL_ALPHA`. */
export const RADAR_FILL_ALPHA = 0.25;

function cssVar(name: string, fallback: string): string {
  if (typeof getComputedStyle !== "function") return fallback;
  return getComputedStyle(document.documentElement).getPropertyValue(name).trim() || fallback;
}

/** The pixel of spoke `k` at `place` (0 centre, 1 rim): screen angles run counter-clockwise from 3 o'clock, y grows down. */
export const radarPoint = (m: RadarModel, lay: RadarLayout, k: number, place: number): [number, number] => {
  const a = (m.g.angles[k] * Math.PI) / 180;
  return [lay.cx + place * lay.R * Math.cos(a), lay.cy - place * lay.R * Math.sin(a)];
};

export function drawRadar(
  canvas: HTMLCanvasElement,
  host: HTMLElement,
  model: RadarModel,
  styles: Record<number, RadarCurveStyle>,
  opts: { showGrid: boolean; title: string },
): RadarLayout | null {
  const ctx = canvas.getContext("2d");
  if (!ctx) return null;
  const W = host.clientWidth || 600, H = host.clientHeight || 400;
  const dpr = typeof window !== "undefined" ? window.devicePixelRatio || 1 : 1;
  canvas.width = Math.round(W * dpr);
  canvas.height = Math.round(H * dpr);
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.clearRect(0, 0, W, H);
  const ink = cssVar("--text", "#e6e6e6");
  const muted = cssVar("--text-dim", "#9aa");
  const t = textSizes(W);
  const message = (text: string) => {
    ctx.fillStyle = muted;
    ctx.font = monoFont(t.tick);
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText(text, W / 2, H / 2);
    return null;
  };
  if (model.refusal) return message(model.refusal);
  if (!model.data) return null;
  const g = model.g;

  ctx.font = monoFont(t.tick);
  const lines = model.names.map((nm) => wrapName(nm));
  const lineH = t.tick + 2;
  const widest = Math.max(...lines.flat().map((l) => ctx.measureText(l).width), 0);
  const maxLines = Math.max(...lines.map((l) => l.length), 1);
  const legendW = Math.max(...model.curves.map((c) => ctx.measureText(c.name).width), 0) + 34;
  const top = 52 + (opts.title ? t.title + 12 : 0), bottom = model.note ? t.note + 14 : 8;
  const padX = widest + 16, padY = maxLines * lineH + 10;
  const rightRoom = legendW + 8;
  const R = Math.max(10, Math.min((W - rightRoom) / 2 - padX, (H - top - bottom) / 2 - padY));
  const lay: RadarLayout = { cx: (W - rightRoom) / 2, cy: top + (H - top - bottom) / 2, R };
  const P = (k: number, p: number) => radarPoint(model, lay, k, p);

  if (opts.title) {
    ctx.fillStyle = ink;
    ctx.font = monoFont(t.title);
    ctx.textAlign = "center";
    ctx.textBaseline = "top";
    ctx.fillText(opts.title, lay.cx, 54);
  }
  // Web: a polygon per ring, a line per spoke.
  ctx.strokeStyle = muted;
  ctx.lineWidth = 1;
  for (let j = 1; j <= g.rings; j++) {
    if (!opts.showGrid && j < g.rings) continue; // the rim always stands
    ctx.beginPath();
    for (let k = 0; k < g.n; k++) {
      const [x, y] = P(k, j / g.rings);
      if (k === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
    }
    ctx.closePath();
    ctx.stroke();
  }
  if (opts.showGrid) {
    ctx.beginPath();
    for (let k = 0; k < g.n; k++) { const [x, y] = P(k, 1); ctx.moveTo(lay.cx, lay.cy); ctx.lineTo(x, y); }
    ctx.stroke();
  }
  // Spoke names, outside the rim, by the side the spoke points to.
  ctx.fillStyle = ink;
  ctx.font = monoFont(t.tick);
  for (let k = 0; k < g.n; k++) {
    const a = (g.angles[k] * Math.PI) / 180, c = Math.cos(a), s = Math.sin(a);
    const [x, y] = P(k, 1);
    const gap = 8;
    ctx.textAlign = c > 0.25 ? "left" : c < -0.25 ? "right" : "center";
    ctx.textBaseline = "middle";
    const ls = lines[k];
    const y0 = y - s * (6 + lineH / 2) - (s > 0.25 ? (ls.length - 1) * lineH : s < -0.25 ? 0 : ((ls.length - 1) * lineH) / 2);
    ls.forEach((l, i) => ctx.fillText(l, x + c * gap, y0 + i * lineH));
  }
  // Tick labels: each carries the true value of the spoke it stands on.
  ctx.fillStyle = muted;
  ctx.font = monoFont(t.note);
  ctx.textAlign = "left";
  ctx.textBaseline = "top";
  g.labelSpokes.forEach((k, i) => g.ringLabels[i].forEach((txt, j) => { const [x, y] = P(k, j / g.rings); ctx.fillText(txt, x + 3, y + 1); }));

  // Curves.
  model.curves.forEach((c, i) => {
    const style = styles[c.channel];
    const color = seriesColor(i, style);
    ctx.strokeStyle = color;
    ctx.fillStyle = color;
    ctx.lineWidth = polarLineWidth(style);
    const dash = dashOf(style, ctx.lineWidth);
    for (const run of radarRuns(c.places)) {
      const pts = run.spokes.map((k) => P(k, c.places[k] as number));
      const path = () => { ctx.beginPath(); pts.forEach(([x, y], q) => (q === 0 ? ctx.moveTo(x, y) : ctx.lineTo(x, y))); };
      if (style?.fill === "under" && pts.length > 1) {
        path();
        if (!run.closed) ctx.lineTo(lay.cx, lay.cy);
        ctx.closePath();
        ctx.globalAlpha = RADAR_FILL_ALPHA;
        ctx.fill();
        ctx.globalAlpha = 1;
      }
      if (dash) ctx.setLineDash(dash);
      path();
      if (run.closed) ctx.closePath();
      ctx.stroke();
      if (dash) ctx.setLineDash([]);
      if (style?.marker) for (const [x, y] of pts) drawPolarMarker(ctx, style.markerShape, x, y, style.markerSize ?? 5);
    }
  });

  // Legend (top right), then the note.
  ctx.font = monoFont(t.legend);
  ctx.textAlign = "left";
  ctx.textBaseline = "middle";
  model.curves.forEach((c, i) => {
    const color = seriesColor(i, styles[c.channel]);
    const y = top + i * (t.legend + 6) + t.legend / 2;
    const x = W - rightRoom + 6;
    ctx.strokeStyle = color;
    ctx.lineWidth = polarLineWidth(styles[c.channel]);
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.lineTo(x + 20, y);
    ctx.stroke();
    ctx.fillStyle = ink;
    ctx.fillText(c.name, x + 26, y);
  });
  if (model.note) {
    ctx.fillStyle = muted;
    ctx.font = monoFont(t.note);
    ctx.textAlign = "center";
    ctx.textBaseline = "bottom";
    ctx.fillText(model.note, lay.cx, H - 4);
  }
  return lay;
}
