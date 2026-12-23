// The 2-D map's colour bar (split out of `mapRender.ts`, which is at its
// module ceiling). Painted by `mapRender.draw` over the SAME [lo, hi] pair the
// heatmap uses, so the bar cannot disagree with the pixels it labels.

import { type CmapSpec, normalize, sampleColormap } from "../../lib/colormap";
import { paintStepBar, stopsOf, type StepStops } from "../../lib/mapPageView";
import type { MapPayload } from "../../lib/mapdataFetch";
import { niceTicks } from "../../lib/niceTicks";
import { withUnit } from "../../lib/unitDisplay";
import { type BarBands, bandTicks, paintBands } from "./mapBarBands";
import { BAR_W, figureFont, type MapMargins } from "./mapTextLayout";

/** Compact numeric label: ≤4 sig figs, exponential outside [1e-3, 1e5). */
export function fmt(v: number): string {
  if (!Number.isFinite(v)) return "—";
  const a = Math.abs(v);
  if (a !== 0 && (a < 1e-3 || a >= 1e5)) return v.toExponential(2);
  return Number(v.toPrecision(4)).toString();
}

/** Interior colour-bar ticks for `[lo, hi]` on a bar `h` px tall: decades on a
 *  log scale (at most six, thinned evenly), round values on a linear one —
 *  never within 12 px of an end, where the range's own labels sit. `y` is px
 *  up from the bar's bottom. */
export function colorbarTicks(lo: number, hi: number, logZ: boolean, h: number): { y: number; label: string }[] {
  let ticks: { v: number; label: string }[];
  if (logZ) {
    if (!(lo > 0 && hi > lo)) return [];
    const k0 = Math.ceil(Math.log10(lo));
    const n = Math.floor(Math.log10(hi)) - k0 + 1;
    const step = Math.max(1, Math.ceil(n / 6));
    ticks = Array.from({ length: Math.ceil(Math.max(0, n) / step) }, (_, i) => {
      const k = k0 + i * step;
      return { v: 10 ** k, label: Math.abs(k) >= 3 ? `1e${k}` : fmt(10 ** k) };
    });
  } else {
    ticks = niceTicks(lo, hi).map((v) => ({ v, label: fmt(v) }));
  }
  return ticks
    .map(({ v, label }) => ({ y: (normalize(v, lo, hi, logZ) ?? -1) * h, label }))
    .filter(({ y }) => y >= 12 && y <= h - 12);
}

export function drawColorbar(
  ctx: CanvasRenderingContext2D,
  p: MapPayload,
  rect: { x: number; y: number; w: number; h: number },
  bx: number, // the bar's left edge (CSS px)
  cmap: CmapSpec,
  lo: number | null,
  hi: number | null,
  logZ: boolean,
  ink: string,
  muted: string,
  m: MapMargins,
  bands?: BarBands,
) {
  const t = m.t;
  const bw = BAR_W;
  const grad = ctx.createLinearGradient(0, rect.y + rect.h, 0, rect.y);
  for (let s = 0; s <= 8; s++) grad.addColorStop(s / 8, `rgb(${sampleColormap(stopsOf(cmap), s / 8).join(", ")})`);
  const steps = (cmap as StepStops).bands;
  const part = (f0: number, f1: number): [number, number, number, number] => [bx, rect.y + rect.h - f1 * rect.h, bw, (f1 - f0) * rect.h];
  if (bands && lo != null && hi != null) paintBands(ctx, bands, lo, hi, logZ, part);
  else if (steps) paintStepBar(ctx, steps, part, lo, hi, logZ);
  else {
    ctx.fillStyle = grad;
    ctx.fillRect(bx, rect.y, bw, rect.h);
  }
  ctx.strokeStyle = muted;
  ctx.strokeRect(bx + 0.5, rect.y + 0.5, bw, rect.h);

  // Endpoint labels show the effective colour range (the log floor when on).
  ctx.fillStyle = muted;
  ctx.font = figureFont(t.legend);
  ctx.textAlign = "left";
  ctx.textBaseline = "middle";
  if (hi != null && !bands) ctx.fillText(fmt(hi), bx + bw + 4, rect.y);
  if (lo != null && !bands) ctx.fillText(fmt(lo), bx + bw + 4, rect.y + rect.h);
  const base = withUnit(p.zLabel, p.zUnit);
  const title = logZ ? `${base} — log` : base;
  // A long tick label beside the bar's middle would run into the rotated title.
  const half = (title.length * t.title * 0.6) / 2 + 4;
  if (lo != null && hi != null) {
    const ticks = bands ? bandTicks(bands, lo, hi, logZ, rect.h, t.legend * 1.8, fmt).map((k) => ({ y: k.f * rect.h, label: k.label })) : colorbarTicks(lo, hi, logZ, rect.h);
    for (const { y, label } of ticks) {
      const sy = rect.y + rect.h - y;
      ctx.beginPath();
      ctx.moveTo(bx + bw - 3, sy);
      ctx.lineTo(bx + bw, sy);
      ctx.stroke();
      if (label.length <= 4 || Math.abs(sy - (rect.y + rect.h / 2)) > half) ctx.fillText(label, bx + bw + 4, sy);
    }
  }
  if (!m.barTitle) return; // a narrow window keeps the numbers and drops the title (`mapMargins`)
  ctx.fillStyle = ink;
  ctx.save();
  ctx.translate(bx + m.barTitleX, rect.y + rect.h / 2);
  ctx.rotate(Math.PI / 2);
  ctx.font = figureFont(t.title);
  ctx.textAlign = "center";
  ctx.textBaseline = "bottom";
  ctx.fillText(title, 0, 0);
  ctx.restore();
}
