// The radar chart's Canvas2D painter: pure (ctx + model in, pixels out), shared by the focused stage and a background window.
// The geometry (`lib/radarOptions`, `lib/radarModel`) is the one the export is sent (`radarWire`); only the layout in pixels is this
// file's: room round the polygon for the spoke names (wrapped, never cut), the title above, the legend at the right, the note below.

import { dashOf } from "../../lib/dashList";
import { figureFont, textSizes } from "../../lib/niceTicks";
import { polarLineWidth } from "../../lib/polar";
import { headTitle } from "../../lib/polarText";
import { drawPolarMarker } from "../../lib/polarMarks";
import { wrapName, radarRuns } from "../../lib/radarOptions";
import type { RadarModel } from "../../lib/radarModel";
import { resolvePlotBg, seriesColor } from "../../lib/uplotOpts";
import type { PolarCurveStyle } from "./PolarStageCore";
import { pxRatioOf } from "../../lib/ownDocument";

export interface RadarCurveStyle extends PolarCurveStyle {
  /** "under" = the polygon is filled (the same translucency as an area). */
  fill?: "none" | "under" | { vs: number };
}

export interface RadarLayout { cx: number; cy: number; R: number }

/** Fill translucency: the screen's area fill (`uplotFill.ts`), as the export's `_FILL_ALPHA`. */
export const RADAR_FILL_ALPHA = 0.25;
/** The rim's width, px (the grid's is 1, as on the other plots). */
export const RADAR_RIM_PX = 1.6;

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
  opts: { showGrid: boolean; title: string; showLegend?: boolean },
): RadarLayout | null {
  const ctx = canvas.getContext("2d");
  if (!ctx) return null;
  const W = host.clientWidth || 600, H = host.clientHeight || 400;
  const dpr = pxRatioOf(canvas);
  canvas.width = Math.round(W * dpr);
  canvas.height = Math.round(H * dpr);
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.clearRect(0, 0, W, H);
  const ink = cssVar("--text", "#e6e6e6");
  const muted = cssVar("--text-dim", "#9aa");
  const grid = resolvePlotBg().gridColor;
  const t = textSizes(W);
  const message = (text: string) => {
    ctx.fillStyle = muted;
    ctx.font = figureFont(t.tick);
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText(text, W / 2, H / 2);
    return null;
  };
  if (model.refusal) return message(model.refusal);
  if (!model.data) return null;
  const g = model.g;

  const lines = model.names.map((nm) => wrapName(nm));
  const legendOn = opts.showLegend !== false; // the plot's legend switch: off, the chart takes the room
  const legendW = legendOn ? Math.min(Math.max(...model.curves.map((c) => ctx.measureText(c.name).width), 0) + 34, Math.max(70, W * 0.3)) : 0;
  const head = headTitle(ctx, opts.title, t.title, W, H);
  const top = 52 + (opts.title ? head.band + 6 : 0), bottom = model.note ? t.note + 14 : 8;
  const rightRoom = legendW + 8;
  const areaW = W - rightRoom, areaH = H - top - bottom, cy = top + areaH / 2;
  let cx = areaW / 2;
  // The radius grows until the widest spoke name, the title and the legend just fit (the rule the export uses: matplotlib's
  // tight layout): bisect on R, the box of every name checked against the free area. A window too small for the names at the
  // normal size shrinks the names (down to 8 px) before it shrinks the chart to nothing.
  let px = t.tick;
  let lineH = px + 2;
  const nameBox = (k: number, R: number) => {
    const a = (g.angles[k] * Math.PI) / 180, c = Math.cos(a), s = Math.sin(a);
    const ls = lines[k];
    const w = Math.max(...ls.map((l) => ctx.measureText(l).width));
    const x = cx + R * c + c * 8;
    const x0 = c > 0.25 ? x : c < -0.25 ? x - w : x - w / 2;
    const y0 = cy - R * s - s * (6 + lineH / 2) - (s > 0.25 ? (ls.length - 1) * lineH : s < -0.25 ? 0 : ((ls.length - 1) * lineH) / 2);
    return { x0, x1: x0 + w, y0, top: y0 - lineH / 2, bottom: y0 + (ls.length - 1) * lineH + lineH / 2, x, align: (c > 0.25 ? "left" : c < -0.25 ? "right" : "center") as CanvasTextAlign, ls };
  };
  const fits = (R: number) => Array.from({ length: g.n }, (_v, k) => nameBox(k, R)).every((b) => b.x0 >= 2 && b.x1 <= areaW - 2 && b.top >= top && b.bottom <= top + areaH);
  const MIN_R = Math.min(40, Math.min(areaW, areaH) / 3);
  const solve = (): number => {
    ctx.font = figureFont(px);
    lineH = px + 2;
    const hi0 = Math.max(MIN_R, Math.min(areaW, areaH) / 2);
    if (fits(hi0)) return hi0;
    let lo = MIN_R, hi = hi0;
    for (let i = 0; i < 24; i++) { const mid = (lo + hi) / 2; if (fits(mid)) lo = mid; else hi = mid; }
    return lo;
  };
  // Names shrink (to 9 px) while the chart would be under 60 % of the free width or height.
  let R = solve();
  while (px > 9 && R < 0.3 * Math.min(areaW, areaH)) { px -= 1; R = solve(); }
  // The names are not symmetric (a long one at one side): slide the centre to balance the two margins, then let R grow into them.
  for (let pass = 0; pass < 2; pass++) {
    const boxes = Array.from({ length: g.n }, (_v, k) => nameBox(k, R));
    cx += (2 - Math.min(...boxes.map((b) => b.x0)) - (areaW - 2 - Math.max(...boxes.map((b) => b.x1)))) / 2;
    R = solve();
  }
  const lay: RadarLayout = { cx, cy, R };
  const P = (k: number, p: number) => radarPoint(model, lay, k, p);

  if (opts.title) {
    ctx.fillStyle = ink;
    ctx.font = figureFont(head.px);
    ctx.textAlign = "center";
    ctx.textBaseline = "top";
    head.lines.forEach((line, i) => ctx.fillText(line, lay.cx, 54 + i * head.px * 1.25, W - 16));
  }
  // Web: a polygon per ring, a line per spoke.
  ctx.strokeStyle = grid;
  for (let j = 1; j <= g.rings; j++) {
    if (!opts.showGrid && j < g.rings) continue; // the rim always stands
    ctx.lineWidth = j === g.rings ? RADAR_RIM_PX : 1; // the other plots' grid width; the rim a little stronger
    ctx.beginPath();
    for (let k = 0; k < g.n; k++) {
      const [x, y] = P(k, j / g.rings);
      if (k === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
    }
    ctx.closePath();
    ctx.stroke();
  }
  if (opts.showGrid) {
    ctx.lineWidth = 1;
    ctx.beginPath();
    for (let k = 0; k < g.n; k++) { const [x, y] = P(k, 1); ctx.moveTo(lay.cx, lay.cy); ctx.lineTo(x, y); }
    ctx.stroke();
  }
  // Spoke names, outside the rim, by the side the spoke points to.
  ctx.fillStyle = ink;
  ctx.font = figureFont(px);
  const kept: ReturnType<typeof nameBox>[] = []; // names thin out where they would stand on each other (many spokes)
  for (let k = 0; k < g.n; k++) {
    const b = nameBox(k, lay.R);
    if (kept.some((o) => b.x0 < o.x1 + 2 && b.x1 > o.x0 - 2 && b.top < o.bottom && b.bottom > o.top)) continue;
    kept.push(b);
    ctx.textAlign = b.align;
    ctx.textBaseline = "middle";
    b.ls.forEach((l, i) => ctx.fillText(l, b.x, b.y0 + i * lineH));
  }
  // Tick labels: each carries the true value of the spoke it stands on.
  ctx.fillStyle = muted;
  ctx.font = figureFont(t.note);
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
  ctx.font = figureFont(t.legend);
  ctx.textAlign = "left";
  ctx.textBaseline = "middle";
  if (legendOn) model.curves.forEach((c, i) => {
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
    ctx.fillText(c.name, x + 26, y, Math.max(10, legendW - 34));
  });
  if (model.note) {
    ctx.fillStyle = muted;
    ctx.font = figureFont(t.note);
    ctx.textAlign = "center";
    ctx.textBaseline = "bottom";
    ctx.fillText(model.note, lay.cx, H - 4);
  }
  return lay;
}
