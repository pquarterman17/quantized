// The canvas half of the axis popup's "Line & ticks" fields (`lib/axisLines.ts` is the rule, `calc/axis_lines.py` the
// export). An axis with any of them draws its own line and ticks here, the way `axisExtras`' plugin already draws an
// offset axis' ticks: uPlot's own ticks are hidden and the labels moved out by the outward tick length. An axis without
// them is untouched, so every existing plot draws the same pixels.
//
// Units: lengths and widths are points, drawn at 96/72 css px like the rest of the axis family (`ptToPx`).
// Unset lengths keep the canvas' old ones: major 10 px out and 6 px in, minor 3 px.

import type uPlot from "uplot";

import { cleanLines, lineShown, withoutOpposite, type AxisLines, type SpecialTick, type TickDir, type TickLook } from "./axisLines";
import { growSize, ptToPx } from "./axisStyleExtras";
import { rememberTicks } from "./noteFace";
import type { Box } from "./noteKeepInFrame";
import { plotRatio } from "./plotRatio";

/** What one kind of tick draws: css px outward and inward of the axis line, and its width. */
export interface TickExtent {
  out: number;
  inn: number;
  width: number;
  /** false: no ticks of this kind at all (direction none). */
  on: boolean;
}

export interface LinesPlan {
  /** The axis line: drawn (true), explicitly hidden (false) or default (undefined, the canvas draws none). */
  show: boolean | undefined;
  /** Line width, css px, and colour (null = the axis ink). */
  lineWidth: number;
  color: string | null;
  major: TickExtent;
  majorDir: TickDir;
  minor: TickExtent;
  opposite: { line: boolean; ticks: boolean; labels: boolean } | null;
}

/** The extent of `look` for a tick of `kind`, with `dir` the direction in force. */
export function tickExtent(look: TickLook | undefined, dir: TickDir, kind: "major" | "minor"): TickExtent {
  const width = ptToPx(look?.width ?? 0.75);
  if (dir === "none") return { out: 0, inn: 0, width, on: false };
  const out0 = kind === "major" ? 10 : 3;
  const in0 = kind === "major" ? 6 : 3;
  if (look?.length !== undefined) {
    const len = ptToPx(look.length);
    return dir === "out" ? { out: len, inn: 0, width, on: true } : dir === "in" ? { out: 0, inn: len, width, on: true } : { out: len / 2, inn: len / 2, width, on: true };
  }
  return { out: dir === "in" ? 0 : out0, inn: dir === "out" ? 0 : in0, width, on: true };
}

/** The plan of an axis' `lines` (`legacyDir` = `AxisFormat.ticks`), or null when it has none worth drawing. */
export function linesPlan(raw: unknown, legacyDir: TickDir | undefined, allowOpposite: boolean, frame = false): LinesPlan | null {
  const clean: AxisLines | undefined = cleanLines(raw);
  const l = allowOpposite ? clean : withoutOpposite(clean);
  // Tick labels alone (`axisLabelsDraw`) leave the line and the ticks to uPlot.
  if (!l || !(l.line || l.major || l.minor || l.opposite || l.special)) return null;
  const dir = l.major?.dir ?? legacyDir ?? "out";
  // With the axis box on, the box's line of this axis takes a styled axis line (a width or a colour) as well.
  const boxLine = frame && allowOpposite && (l.line?.width !== undefined || l.line?.color !== undefined);
  return {
    show: lineShown(l.line),
    lineWidth: ptToPx(l.line?.width ?? 0.75),
    color: l.line?.color ?? null,
    major: tickExtent(l.major, dir, "major"),
    majorDir: dir,
    minor: tickExtent(l.minor, l.minor?.dir ?? dir, "minor"),
    opposite: boxLine || l.opposite ? { line: l.opposite?.line ?? boxLine, ticks: !!l.opposite?.ticks, labels: !!l.opposite?.labels } : null,
  };
}

/** Hide uPlot's own ticks on `axis`, move its labels out by the outward tick length and grow its band if that is more
 *  than uPlot's own 10 px. */
export function applyLinesToAxis(axis: uPlot.Axis, plan: LinesPlan): void {
  const out = plan.major.out;
  axis.ticks = { ...axis.ticks, show: false };
  axis.gap = (axis.gap ?? 5) + out;
  if (out > 10) growSize(axis, () => out - 10);
}

/** The axis on the opposite side that carries the tick LABELS (top of X, right of Y): it follows the primary axis'
 *  ticks and text exactly. Its ticks and line are drawn by `drawLines`. Null when it needs no band of its own. */
export function oppositeAxis(primary: uPlot.Axis, idx: number, plan: LinesPlan, blank = false): uPlot.Axis | null {
  const o = plan.opposite;
  if (!o || !(o.labels || (o.ticks && plan.major.out > 0))) return null;
  const px = o.labels ? null : Math.ceil(plan.major.out) + 2;
  const mirror = (u: uPlot): { _splits?: number[]; _values?: (string | number | null)[] } => u.axes[idx] as never;
  // Only keys the primary has: uPlot's axis defaults are overwritten by an explicit undefined.
  const own = (k: keyof uPlot.Axis): Partial<uPlot.Axis> => (primary[k] === undefined ? {} : ({ [k]: primary[k] } as Partial<uPlot.Axis>));
  return {
    scale: primary.scale ?? (idx === 0 ? "x" : "y"),
    side: idx === 0 ? 0 : 1,
    ...own("stroke"),
    ...own("font"),
    ...own("rotate"),
    ...own("filter"),
    ...own("space"),
    ...(o.labels ? own("gap") : { gap: 0 }),
    size: px ?? primary.size ?? 50,
    grid: { show: false },
    ticks: { show: false },
    border: { show: false },
    splits: (u) => mirror(u)._splits ?? [],
    // `blank`: the primary's labels are drawn by `axisLabelsDraw`, on both sides.
    values: o.labels && !blank ? (u) => mirror(u)._values ?? [] : (_u, splits) => splits.map(() => ""),
  };
}

/** Minor tick values between the majors (the extras plugin's rule: `count` per gap, none at a major). */
export function minorValues(majors: readonly number[], count: number, skip?: (v: number) => boolean): number[] {
  if (majors.length < 2 || count <= 0) return [];
  const step = (majors[1] - majors[0]) / (count + 1);
  const out: number[] = [];
  for (let v = majors[0] - step * count; v <= majors[majors.length - 1] + step * count; v += step) {
    if (majors.some((m) => Math.abs(m - v) < step / 2) || skip?.(v)) continue;
    out.push(v);
  }
  return out;
}

export interface LinesEdge {
  key: string;
  horizontal: boolean;
  /** -1 for a bottom or right axis, 1 for a top or left one: the direction of the plot area from the axis. */
  inward: number;
  /** The axis line's position, device px. */
  edge: number;
  majors: readonly number[];
  minors: readonly number[];
  /** Typed ticks with a colour or a length of their own (`lines.special`). */
  special?: readonly SpecialTick[];
}

function stroke(u: uPlot, color: string, widthPx: number): void {
  const pr = plotRatio(u);
  u.ctx.strokeStyle = color;
  u.ctx.setLineDash([]);
  u.ctx.lineWidth = Math.max(1, Math.round(widthPx * pr));
}

function line(u: uPlot, horizontal: boolean, edge: number): void {
  const { left, top, width, height } = u.bbox;
  const { ctx } = u;
  ctx.beginPath();
  if (horizontal) {
    ctx.moveTo(left, edge);
    ctx.lineTo(left + width, edge);
  } else {
    ctx.moveTo(edge, top);
    ctx.lineTo(edge, top + height);
  }
  ctx.stroke();
}

function ticks(u: uPlot, e: LinesEdge, values: readonly number[], t: TickExtent, edge: number, inward: number, color: string, own?: (v: number) => { t: TickExtent; color: string } | null): void {
  if (!t.on) return;
  const pr = plotRatio(u);
  const { left, top, width, height } = u.bbox;
  const [lo, hi] = e.horizontal ? [left, left + width] : [top, top + height];
  stroke(u, color, t.width);
  const marks: Box[] = [];
  for (const v of values) {
    const o = own?.(v);
    if (o) stroke(u, o.color, o.t.width);
    const p = u.valToPos(v, e.key, true);
    if (!Number.isFinite(p) || p < lo - 1 || p > hi + 1) continue; // minors run past the ends of the majors
    const tk = o?.t ?? t;
    const a = edge - inward * tk.out * pr;
    const b = edge + inward * tk.inn * pr;
    marks.push(e.horizontal ? { left: p, top: Math.min(a, b), width: 1, height: Math.abs(b - a) } : { left: Math.min(a, b), top: p, width: Math.abs(b - a), height: 1 });
    u.ctx.beginPath();
    if (e.horizontal) {
      u.ctx.moveTo(p, a);
      u.ctx.lineTo(p, b);
    } else {
      u.ctx.moveTo(a, p);
      u.ctx.lineTo(b, p);
    }
    u.ctx.stroke();
    if (o) stroke(u, color, t.width);
  }
  rememberTicks(u, `${e.key}:${edge}:${own ? "M" : "m"}`, marks); // where the notes can be crossed by them (lib/noteFace.ts)
}

/** Draw the axis line, its ticks and the opposite side's line and ticks. Call inside a saved context. */
export function drawLines(u: uPlot, plan: LinesPlan, ink: string, e: LinesEdge): void {
  const color = plan.color ?? ink;
  if (plan.show) {
    stroke(u, color, plan.lineWidth);
    line(u, e.horizontal, e.edge);
  }
  const own = (v: number): { t: TickExtent; color: string } | null => {
    const sp = e.special?.find((s) => (s.color || s.length !== undefined) && Math.abs(s.at - v) <= 1e-9 * Math.max(1, Math.abs(v)));
    if (!sp) return null;
    const t = sp.length === undefined ? plan.major : { ...tickExtent({ length: sp.length }, plan.majorDir, "major"), width: plan.major.width };
    return { t, color: sp.color ?? color };
  };
  ticks(u, e, e.majors, plan.major, e.edge, e.inward, color, own);
  ticks(u, e, e.minors, plan.minor, e.edge, e.inward, color);
  const o = plan.opposite;
  if (!o) return;
  const { left, top, width, height } = u.bbox;
  // The side the axis is not on: a bottom axis' top, a top axis' bottom, a left axis' right, a right axis' left.
  const opposite = e.horizontal ? (e.inward < 0 ? top : top + height) : e.inward < 0 ? left : left + width;
  if (o.line) {
    stroke(u, color, plan.lineWidth);
    line(u, e.horizontal, opposite);
  }
  if (o.ticks) {
    ticks(u, e, e.majors, plan.major, opposite, -e.inward, color, own);
    ticks(u, e, e.minors, plan.minor, opposite, -e.inward, color);
  }
}
