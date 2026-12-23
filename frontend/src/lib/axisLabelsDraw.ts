// The canvas half of tick labels and special ticks (plan item 54: P21-P24, P30); the export is `calc/axis_labels.py`,
// the fields and their check `lib/axisLines.ts`. uPlot cannot hide, colour, restyle or (on a Y axis) rotate its tick
// labels, so an axis that asks for any of those has its labels drawn here instead: uPlot's own `values` are kept (to
// measure the band and to draw from) and handed on blank. An axis that asks for none is untouched.
//
//   labels.show / color / family / bold   `lines.labels`
//   rotate (any axis)                     `AxisFormat.rotate`, degrees counter-clockwise, about the label's end
//   special                               `lines.special`: colour of a typed tick's label (and tick), its own tick
//                                         length (`axisLinesDraw`), a grid line of its own (`drawSpecialGrid`)

import type uPlot from "uplot";

import { cssFamily } from "./annotationFont";
import { cleanLines, type AxisLines, type SpecialTick } from "./axisLines";
import { GRID_PT, gridDash, ptToPx } from "./axisStyleExtras";
import { FIGURE_FAMILY } from "./figureFont";
import { plotRatio } from "./plotRatio";

type Texts = (string | number | null)[];
type ValuesFn = (u: uPlot, splits: number[], axisIdx: number, space: number, incr: number) => Texts;
type SizeFn = (u: uPlot, values: Texts | null, axisIdx: number, cycle: number) => number;
type Held = uPlot.Axis & { _qzTexts?: Texts; _splits?: number[] };

export interface LabelPlan {
  show: boolean;
  color: string | null;
  family: string | null;
  bold: boolean;
  /** Degrees, counter-clockwise. */
  rotate: number;
  special: readonly SpecialTick[];
  /** The opposite side's labels are drawn too (`lines.opposite.labels`). */
  opposite: boolean;
}

/** The plan for an axis whose labels are drawn here, or null when uPlot's own draw is enough. */
export function labelPlan(raw: unknown, rotate: number | undefined, idx: number, opposite: boolean): LabelPlan | null {
  const l: AxisLines | undefined = cleanLines(raw);
  const lab = l?.labels;
  const special = l?.special ?? [];
  const turns = idx > 0 && !!rotate; // uPlot turns only the bottom X axis' labels
  const owns = lab?.show === false || !!lab?.color || !!lab?.family || !!lab?.bold || turns || special.some((s) => s.color);
  if (!owns) return null;
  return { show: lab?.show !== false, color: lab?.color ?? null, family: lab?.family ?? null, bold: !!lab?.bold, rotate: rotate ?? 0, special, opposite };
}

/** Keep uPlot's label texts on the axis and hand it blanks; measure the band from the real texts. Call after every other
 *  change to the axis' `values`, `size`, `gap` and ticks. */
export function applyLabelsToAxis(axis: uPlot.Axis, plan: LabelPlan, idx: number, horizontal: boolean): void {
  const inner = axis.values as ValuesFn | undefined;
  const base = axis.size;
  (axis as { _qzNoNumbers?: boolean })._qzNoNumbers = !plan.show; // a bare axis has no number for a "×10ⁿ" to scale (lib/autoTickValues.ts)
  const ticksOut = () => (axis.ticks?.show === false ? 0 : axis.ticks?.size ?? 10);
  axis.values = function (this: Held, u, splits, i, space, incr) {
    const texts = inner ? inner(u, splits, i, space, incr) : splits.map((v) => (v == null ? null : String(v)));
    this._qzTexts = texts;
    return texts.map(() => "");
  } as ValuesFn;
  axis.size = function (u, values, i, cycle) {
    if (!plan.show) return Math.ceil(ticksOut() + (axis.gap ?? 5) + 2);
    const texts = (u.axes[idx] as Held | undefined)?._qzTexts ?? values; // not `this`: the opposite side's axis measures with it too
    const b = typeof base === "function" ? (base as SizeFn)(u, texts, i, cycle) : base ?? 50;
    if (!plan.rotate || !texts) return b;
    const font = typeof axis.font === "string" ? axis.font : "12px sans-serif";
    const px = Number(/([\d.]+)px/.exec(font)?.[1] ?? 12);
    const prev = u.ctx.font;
    u.ctx.font = font;
    const w = Math.max(0, ...texts.map((t) => (t == null ? 0 : u.ctx.measureText(String(t)).width)));
    u.ctx.font = prev;
    const rad = (Math.abs(plan.rotate) * Math.PI) / 180;
    const turned = horizontal ? w * Math.sin(rad) + px * Math.cos(rad) - px : w * Math.cos(rad) + px * Math.sin(rad) - w;
    return b + Math.max(0, Math.ceil(turned));
  } as SizeFn;
}

/** A canvas font string: uPlot's tick font with the chosen family and weight. */
export function labelFont(font: string, family: string | null, bold: boolean): string {
  const m = /^(.*?)([\d.]+)px\s+(.*)$/.exec(font);
  if (!m) return font;
  const fam = family ? `${cssFamily(family)}, ${FIGURE_FAMILY}` : m[3];
  return `${m[1]}${bold ? "bold " : ""}${m[2]}px ${fam}`;
}

const close = (a: number, b: number): boolean => Math.abs(a - b) <= 1e-9 * Math.max(1, Math.abs(a), Math.abs(b));

export interface LabelEdge {
  key: string;
  horizontal: boolean;
  /** -1 for a bottom or right axis, 1 for a top or left one. */
  inward: number;
  /** The axis line's position, device px. */
  edge: number;
  /** Where the labels start from the edge, css px (ticks plus gap, as uPlot places them). */
  offset: number;
}

function drawSide(u: uPlot, axis: Held, plan: LabelPlan, e: LabelEdge, edge: number, inward: number, ink: string, font: string): void {
  const { ctx } = u;
  const pr = plotRatio(u);
  const texts = axis._qzTexts ?? [];
  const splits = axis._splits ?? [];
  const { left, top, width, height } = u.bbox;
  const [lo, hi] = e.horizontal ? [left, left + width] : [top, top + height];
  const rot = plan.rotate;
  ctx.font = font;
  for (let i = 0; i < texts.length; i++) {
    const text = texts[i];
    if (text == null || text === "" || splits[i] == null) continue;
    const p = u.valToPos(splits[i], e.key, true);
    if (!Number.isFinite(p) || p < lo - 1 || p > hi + 1) continue;
    ctx.fillStyle = plan.special.find((s) => s.color && close(s.at, splits[i]))?.color ?? plan.color ?? ink;
    const away = e.offset * pr * -inward; // outward from the edge
    const x = e.horizontal ? p : edge + away;
    const y = e.horizontal ? edge + away : p;
    ctx.textAlign = e.horizontal ? (rot ? ((rot > 0) === (inward < 0) ? "right" : "left") : "center") : inward > 0 ? "right" : "left";
    ctx.textBaseline = e.horizontal && !rot ? (inward < 0 ? "top" : "bottom") : "middle";
    ctx.save();
    ctx.translate(x, y);
    if (rot) ctx.rotate((-rot * Math.PI) / 180);
    ctx.fillText(String(text), 0, 0);
    ctx.restore();
  }
}

/** Draw the labels of axis `idx` (and the opposite side's, when asked), in the plan's colour, font and angle. Call inside a
 *  saved context. */
export function drawLabels(u: uPlot, idx: number, plan: LabelPlan, e: LabelEdge, ink: string): void {
  if (!plan.show) return;
  const axis = u.axes[idx] as Held;
  const stroke = axis.stroke as unknown;
  const base = typeof stroke === "function" ? String((stroke as (u: uPlot, i: number) => unknown)(u, idx)) : String(stroke ?? ink);
  const font = labelFont(typeof axis.font === "string" ? axis.font : (axis.font as unknown as string[])?.[0] ?? "12px sans-serif", plan.family, plan.bold);
  drawSide(u, axis, plan, e, e.edge, e.inward, base, font);
  if (!plan.opposite) return;
  const { left, top, width, height } = u.bbox;
  const far = e.horizontal ? (e.inward < 0 ? top : top + height) : e.inward < 0 ? left : left + width;
  drawSide(u, axis, plan, e, far, -e.inward, base, font);
}

/** The grid line of each special tick that has one, drawn under the series (call from `drawAxes`). */
export function drawSpecialGrid(u: uPlot, idx: number, key: string, horizontal: boolean, special: readonly SpecialTick[]): void {
  const axis = u.axes[idx] as Held;
  const splits = axis._splits ?? [];
  const { ctx } = u;
  const pr = plotRatio(u);
  const { left, top, width, height } = u.bbox;
  const gs = axis.grid?.stroke as unknown;
  const dflt = typeof gs === "function" ? String((gs as (u: uPlot, i: number) => unknown)(u, idx)) : String(gs ?? "#888");
  ctx.save();
  for (const s of special) {
    if (!s.grid || !splits.some((v) => v != null && close(v, s.at))) continue;
    const p = u.valToPos(s.at, key, true);
    if (!Number.isFinite(p) || (horizontal ? p < left || p > left + width : p < top || p > top + height)) continue;
    ctx.strokeStyle = s.grid.color ?? dflt;
    const pt = s.grid.width ?? GRID_PT;
    ctx.lineWidth = Math.max(1, ptToPx(pt) * pr);
    ctx.setLineDash(gridDash(s.grid.dash, pt).map((d) => d * pr));
    ctx.beginPath();
    if (horizontal) {
      ctx.moveTo(p, top);
      ctx.lineTo(p, top + height);
    } else {
      ctx.moveTo(left, p);
      ctx.lineTo(left + width, p);
    }
    ctx.stroke();
  }
  ctx.restore();
}
