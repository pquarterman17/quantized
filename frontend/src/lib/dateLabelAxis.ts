// The screen's side of readable date labels (lib/dateLabelFit.ts): wrap a date axis' `values` so that, once uPlot knows the real
// scale, the labels that would touch their neighbour are shortened or thinned. The splits are never touched, so every tick mark stays.
// Measured in canvas pixels with the axis' own font; a gap of one character. Rides the axis-extras chunk (lib/axisExtras.ts).

import type uPlot from "uplot";

import { type DateMode, fitDateLabels } from "./dateLabelFit";

type ValuesFn = Extract<NonNullable<uPlot.Axis["values"]>, (...args: never[]) => unknown>;

/** `axis` with its labels fitted. `auto`: the labels are the automatic ones (a shorter form is allowed). */
export function fitDateAxis(axis: uPlot.Axis, vertical: boolean, auto: boolean, mode: DateMode): void {
  const inner = axis.values;
  if (typeof inner !== "function") return;
  const values = inner as ValuesFn;
  axis.values = (u, splits, axisIdx, foundSpace, foundIncr) => {
    const full = values(u, splits, axisIdx, foundSpace, foundIncr);
    if (!u?.ctx || !foundSpace) return full; // nothing to measure with (no canvas yet), or the cursor asking for the text of one value
    const live = (u.axes?.[axisIdx] ?? {}) as uPlot.Axis & { font?: unknown };
    const font = Array.isArray(live.font) ? String(live.font[0]) : typeof live.font === "string" ? live.font : "";
    const ctx = u.ctx;
    const before = ctx.font;
    if (font) ctx.font = font;
    const px = Number(/(\d+(?:\.\d+)?)px/.exec(ctx.font)?.[1] ?? 12);
    const size = vertical ? () => px * 1.15 : (label: string) => ctx.measureText(label).width;
    const key = axis.scale ?? (vertical ? "y" : "x");
    const out = fitDateLabels({
      ticks: splits.map((v) => (v == null ? NaN : v)),
      full: full.map((l) => (l == null ? null : String(l))),
      auto,
      mode,
      span: [0, Math.max(vertical ? ctx.canvas.height : ctx.canvas.width, vertical ? u.bbox.top + u.bbox.height : u.bbox.left + u.bbox.width)], // `valToPos` counts from the canvas edge: the label stays on the canvas
      size,
      pos: (t) => u.valToPos(t, key, true),
      gap: ctx.measureText("0").width,
    });
    ctx.font = before;
    return out;
  };
}
