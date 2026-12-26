// The Smith chart's Canvas2D painter: pure (ctx + model in, pixels out), shared by the focused stage and a background window. The
// geometry (grid circles, arcs, labels, Gamma of every point) is `lib/smithModel` / `lib/smithOptions`, the one the export is sent
// (`smithWire`); only the layout in pixels is this file's: a square chart with room for the reactance labels round the rim, the
// title above, the legend at the right, the caption (what the two columns were read as), the note and the cursor readout below.

import { wrapWords } from "./canvasWrap";
import { dashOf } from "../../lib/dashList";
import { figureFont, textSizes } from "../../lib/niceTicks";
import { polarLineWidth } from "../../lib/polar";
import { headTitle } from "../../lib/polarText";
import { drawPolarMarker } from "../../lib/polarMarks";
import type { SmithModel } from "../../lib/smithModel";
import { resolvePlotBg, seriesColor } from "../../lib/uplotOpts";
import { RADAR_RIM_PX } from "./radarDraw";
import type { PolarCurveStyle } from "./PolarStageCore";
import { pxRatioOf } from "../../lib/ownDocument";

export interface SmithLayout { cx: number; cy: number; R: number }

export const smithPixel = (lay: SmithLayout, g: readonly [number, number]): [number, number] => [lay.cx + g[0] * lay.R, lay.cy - g[1] * lay.R];

function cssVar(name: string, fallback: string): string {
  if (typeof getComputedStyle !== "function") return fallback;
  return getComputedStyle(document.documentElement).getPropertyValue(name).trim() || fallback;
}

/** The arc's points as a polyline in Gamma coordinates (counter-clockwise from `a0` to `a1`, degrees). */
export function arcPoints(a: { cx: number; cy: number; r: number; a0: number; a1: number }, n = 48): [number, number][] {
  return Array.from({ length: n + 1 }, (_v, i) => {
    const t = ((a.a0 + ((a.a1 - a.a0) * i) / n) * Math.PI) / 180;
    return [a.cx + a.r * Math.cos(t), a.cy + a.r * Math.sin(t)] as [number, number];
  });
}

export function drawSmith(
  canvas: HTMLCanvasElement,
  host: HTMLElement,
  model: SmithModel,
  style: PolarCurveStyle | undefined,
  opts: { showGrid: boolean; title: string; hover: number | null; readout: string; showLegend?: boolean },
): SmithLayout | null {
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
  if (model.refusal) {
    ctx.fillStyle = muted;
    ctx.font = figureFont(t.tick);
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText(model.refusal, W / 2, H / 2, W - 16);
    return null;
  }
  const head = headTitle(ctx, opts.title, t.title, W, H);
  const top = 52 + (opts.title ? head.band + 6 : 0);
  // the caption, note and readout under the chart: broken into lines that fit the width, each block taking the room of its lines
  ctx.font = figureFont(t.tick);
  const capLines = wrapWords(ctx, model.caption, W - 16);
  ctx.font = figureFont(t.note);
  const noteLines = model.note ? wrapWords(ctx, model.note, W - 16) : [];
  const readLines = opts.readout ? wrapWords(ctx, opts.readout, W - 16) : [];
  const bottom = 12 + t.note + (noteLines.length ? noteLines.length * (t.note + 4) : 0) + (capLines.length * (t.tick + 4) + 2) + (readLines.length ? readLines.length * (t.note + 4) : 0);
  const legendOn = opts.showLegend !== false; // the plot's legend switch: off, the chart takes the room
  const legendW = legendOn ? Math.min(Math.max(ctx.measureText(model.name).width, 0) + 40 + model.name.length * 0.4 * t.legend, Math.max(70, W * 0.3)) : 0;
  const m = Math.round(t.tick * 3.4) + 4; // room for the reactance labels round the rim
  const areaW = W - legendW - 8, areaH = H - top - bottom;
  const R = Math.max(20, Math.min(areaW / 2, areaH / 2) - m);
  const lay: SmithLayout = { cx: areaW / 2, cy: top + areaH / 2, R };
  const P = (g: readonly [number, number]) => smithPixel(lay, g);

  if (opts.title) {
    ctx.fillStyle = ink;
    ctx.font = figureFont(head.px);
    ctx.textAlign = "center";
    ctx.textBaseline = "top";
    head.lines.forEach((line, i) => ctx.fillText(line, lay.cx, 54 + i * head.px * 1.25, W - 16));
  }
  // Grid: circles of constant resistance (conductance), arcs of constant reactance (susceptance), the real axis, then the rim.
  ctx.strokeStyle = grid;
  ctx.lineWidth = 1;
  if (opts.showGrid) {
    for (const c of model.grid.circles) { ctx.beginPath(); ctx.arc(lay.cx + c.cx * R, lay.cy - c.cy * R, c.r * R, 0, 2 * Math.PI); ctx.stroke(); }
    for (const a of model.grid.arcs) {
      ctx.beginPath();
      arcPoints(a).forEach((g, i) => { const [x, y] = P(g); if (i === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y); });
      ctx.stroke();
    }
    ctx.beginPath(); ctx.moveTo(...P([-1, 0])); ctx.lineTo(...P([1, 0])); ctx.stroke();
  }
  ctx.lineWidth = RADAR_RIM_PX;
  ctx.beginPath(); ctx.arc(lay.cx, lay.cy, R, 0, 2 * Math.PI); ctx.stroke();
  ctx.fillStyle = muted;
  ctx.font = figureFont(t.note);
  for (const l of model.grid.labels) {
    const [x, y] = P([l.x, l.y]);
    ctx.textAlign = l.ha;
    ctx.textBaseline = l.va === "center" ? "middle" : l.va;
    ctx.fillText(l.text, x + l.dx, y - l.dy);
  }

  // The trace: runs of drawn points; a missing cell or a point outside the unit circle ends a run (never drawn, never clamped).
  const color = seriesColor(0, style);
  ctx.strokeStyle = color;
  ctx.fillStyle = color;
  ctx.lineWidth = polarLineWidth(style);
  const dash = dashOf(style, ctx.lineWidth);
  const spots: ([number, number] | null)[] = model.points.map((p) => (p.gamma ? P(p.gamma) : null));
  if (dash) ctx.setLineDash(dash);
  let run: [number, number][] = [];
  const flush = () => {
    if (run.length > 1) { ctx.beginPath(); run.forEach(([x, y], i) => (i === 0 ? ctx.moveTo(x, y) : ctx.lineTo(x, y))); ctx.stroke(); }
    else if (run.length === 1 && !style?.marker) { ctx.beginPath(); ctx.arc(run[0][0], run[0][1], 2.5, 0, 2 * Math.PI); ctx.fill(); } // a lone point is not lost
    run = [];
  };
  for (const s of spots) { if (s) run.push(s); else flush(); }
  flush();
  if (dash) ctx.setLineDash([]);
  if (style?.marker) for (const s of spots) if (s) drawPolarMarker(ctx, style.markerShape, s[0], s[1], style.markerSize ?? 5);
  // Point labels (the frequency, every n-th drawn point).
  ctx.fillStyle = ink;
  ctx.font = figureFont(t.note);
  ctx.textAlign = "left";
  ctx.textBaseline = "bottom";
  model.points.forEach((p, k) => { const s = spots[k]; if (s && p.label) ctx.fillText(p.label, s[0] + 5, s[1] - 4); });
  if (opts.hover !== null && spots[opts.hover]) {
    const s = spots[opts.hover]!;
    ctx.strokeStyle = ink;
    ctx.lineWidth = 1.5;
    ctx.beginPath(); ctx.arc(s[0], s[1], 6, 0, 2 * Math.PI); ctx.stroke();
  }

  // Legend, then caption, note and the cursor's readout.
  ctx.font = figureFont(t.legend);
  ctx.textAlign = "left";
  ctx.textBaseline = "middle";
  const lx = W - legendW, ly = top + t.legend / 2;
  if (legendOn) {
    ctx.strokeStyle = color;
    ctx.lineWidth = polarLineWidth(style);
    ctx.beginPath(); ctx.moveTo(lx, ly); ctx.lineTo(lx + 20, ly); ctx.stroke();
    ctx.fillStyle = ink;
    ctx.fillText(model.name, lx + 26, ly, Math.max(10, legendW - 34));
  }
  let y = H - 6;
  ctx.textAlign = "center";
  ctx.textBaseline = "bottom";
  ctx.font = figureFont(t.note);
  for (const l of readLines.slice().reverse()) { ctx.fillStyle = ink; ctx.fillText(l, W / 2, y); y -= t.note + 4; }
  for (const l of noteLines.slice().reverse()) { ctx.fillStyle = muted; ctx.fillText(l, W / 2, y); y -= t.note + 4; }
  ctx.fillStyle = ink;
  ctx.font = figureFont(t.tick);
  for (const l of capLines.slice().reverse()) { ctx.fillText(l, W / 2, y); y -= t.tick + 4; }
  return lay;
}
