// The 2-D map's colour bar when its look is saved (`lib/mapLook.ts`): any side, a length and thickness in percent, its own
// title, tick step, number format and text. Painted over the SAME [lo, hi] and centre the heatmap uses; the export reads the
// same settings (`mapLookExport.ts`, `calc/figure_map_look.py`). The legacy bar of `mapColorbar.ts` stays as it was.

import { formatCellValue } from "../../lib/cellLabels";
import { type CmapSpec, normalize } from "../../lib/colormap";
import { type ResolvedBar, rampColour, rampPosition } from "../../lib/mapLook";
import type { MapPayload } from "../../lib/mapdataFetch";
import { pageTicks, paintStepBar, type StepStops } from "../../lib/mapPageView";
import { withUnit } from "../../lib/unitDisplay";
import { barGeometry } from "./mapBarLayout";
import { type BarBands, bandTicks, paintBands } from "./mapBarBands";
import { colorbarTicks, fmt } from "./mapColorbar";
import { figureFont, type MapMargins } from "./mapTextLayout";

/** The text of one tick: a log scale keeps its decade labels; a linear one follows the saved format and digits. */
export function barLabel(v: number, bar: ResolvedBar, logZ: boolean, decade?: string): string {
  if (logZ) return decade ?? fmt(v);
  return bar.format !== null || bar.digits !== null ? formatCellValue(v, bar.format ?? "general", bar.digits ?? 3) : fmt(v);
}

/** The ticks of a bar `len` px long: the saved step's multiples inside the range (no end labels), else the legacy ticks and ends. */
export function barTicks(lo: number, hi: number, logZ: boolean, len: number, bar: ResolvedBar): { f: number; label: string }[] {
  if (!logZ && bar.step !== null) {
    const at = pageTicks(lo, hi, bar.step);
    if (at) return at.map((v) => ({ f: normalize(v, lo, hi, false) ?? 0, label: barLabel(v, bar, false) }));
  }
  const inner = colorbarTicks(lo, hi, logZ, len).map(({ y, label }) => ({ f: y / len, label: logZ ? label : barLabel(lo + (y / len) * (hi - lo), bar, false) }));
  return [{ f: 0, label: barLabel(lo, bar, logZ, fmt(lo)) }, ...inner, { f: 1, label: barLabel(hi, bar, logZ, fmt(hi)) }];
}

export function drawColorbarLook(
  ctx: CanvasRenderingContext2D,
  p: MapPayload,
  rect: { x: number; y: number; w: number; h: number },
  W: number,
  H: number,
  cmap: CmapSpec,
  lo: number | null,
  hi: number | null,
  logZ: boolean,
  centre: number | null,
  ink: string,
  muted: string,
  m: MapMargins,
  bar: ResolvedBar,
  bands?: BarBands,
) {
  if (!bar.show) return;
  const g = barGeometry(rect, m, bar, W, H, m.t);
  const { x, y, w, h, px } = g;
  const len = g.vertical ? h : w;
  if (lo !== null && hi !== null) {
    const grad = g.vertical ? ctx.createLinearGradient(0, y + h, 0, y) : ctx.createLinearGradient(x, 0, x + w, 0);
    const steps = centre === null ? (cmap as StepStops).bands : undefined; // a centre value bends the ramp: the gradient follows it
    const part = (f0: number, f1: number): [number, number, number, number] => (g.vertical ? [x, y + h - f1 * h, w, (f1 - f0) * h] : [x + f0 * w, y, (f1 - f0) * w, h]);
    if (bands) paintBands(ctx, bands, lo, hi, logZ, part);
    else if (steps) paintStepBar(ctx, steps, part, lo, hi, logZ);
    else for (let s = 0; s <= 32; s++) {
      const f = s / 32;
      const v = logZ ? Math.exp(Math.log(lo) + f * (Math.log(hi) - Math.log(lo))) : lo + f * (hi - lo);
      const t = Math.min(1, Math.max(0, rampPosition(v, lo, hi, logZ, centre) ?? f));
      grad.addColorStop(f, `rgb(${rampColour(cmap, t).join(", ")})`);
    }
    if (!bands && !steps) {
      ctx.fillStyle = grad;
      ctx.fillRect(x, y, w, h);
    }
  }
  ctx.strokeStyle = muted;
  ctx.lineWidth = 1;
  ctx.strokeRect(x + 0.5, y + 0.5, w, h);

  const style = `${bar.italic ? "italic " : ""}${bar.bold ? "bold " : ""}`;
  ctx.fillStyle = muted;
  ctx.font = figureFont(px.tick, style);
  const side = g.labelSide;
  ctx.textAlign = side === "right" ? "left" : side === "left" ? "right" : "center";
  ctx.textBaseline = side === "top" ? "bottom" : side === "bottom" ? "top" : "middle";
  let lastEnd = -Infinity;
  if (lo !== null && hi !== null) {
    const base = withUnit(p.zLabel, p.zUnit);
    const half = g.vertical ? ((bar.title ?? base).length * px.title * 0.6) / 2 + 4 : 0;
    const ticks = bands && bar.step === null ? bandTicks(bands, lo, hi, logZ, len, px.tick * 1.8, (v) => barLabel(v, bar, false)) : barTicks(lo, hi, logZ, len, bar);
    for (const { f, label } of ticks) {
      const along = g.vertical ? y + h - f * h : x + f * w;
      const [x0, y0, x1, y1] =
        side === "right" ? [x + w, along, x + w + 3, along] : side === "left" ? [x, along, x - 3, along] : side === "top" ? [along, y, along, y - 3] : [along, y + h, along, y + h + 3];
      ctx.beginPath();
      ctx.moveTo(x0, y0);
      ctx.lineTo(x1, y1);
      ctx.stroke();
      if (g.vertical) {
        if (label.length <= 4 || Math.abs(along - (y + h / 2)) > half) ctx.fillText(label, side === "right" ? x + w + 4 : x - 4, along);
      } else {
        const halfW = (label.length * px.tick * 0.6) / 2;
        if (along - halfW < lastEnd + 4) continue; // a label that would touch the one before it is left out (the tick stays)
        ctx.fillText(label, along, side === "top" ? y - 4 : y + h + 4);
        lastEnd = along + halfW;
      }
    }
  }
  if (!m.barTitle) return;
  const base = withUnit(p.zLabel, p.zUnit);
  const title = bar.title ?? (logZ ? `${base} — log` : base);
  ctx.fillStyle = ink;
  ctx.font = figureFont(px.title, style);
  ctx.textAlign = "center";
  ctx.save();
  if (g.vertical) {
    const cy = y + h / 2;
    if (side === "right") {
      ctx.translate(x + w + 4 + px.labelsW + 8, cy);
      ctx.rotate(Math.PI / 2);
    } else {
      ctx.translate(x - 4 - px.labelsW - 8, cy);
      ctx.rotate(-Math.PI / 2);
    }
    ctx.textBaseline = "bottom";
  } else if (side === "top") {
    ctx.translate(x + w / 2, y - 4 - px.labelsH - 6);
    ctx.textBaseline = "bottom";
  } else {
    ctx.translate(x + w / 2, y + h + 4 + px.labelsH + 6);
    ctx.textBaseline = "top";
  }
  ctx.fillText(title, 0, 0);
  ctx.restore();
}
