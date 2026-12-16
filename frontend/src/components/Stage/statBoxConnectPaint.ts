// The connect line and the curve beside the boxes of a box plot (plan item 53, S19 and S20): the wire objects of a draw, as the screen and
// the export both read them (`lib/boxConnect`; twin `calc/figure_box_connect.py`), and the painters. A plot with neither is not touched.

import {
  CURVE_REACH, connectWire, curveWire, linePaths, rowPaths,
  type ConnectWire, type CurveWire, type Path, type PointAt, type Profile,
} from "../../lib/boxConnect";
import { ALL_GROUPS, lookOf } from "../../lib/boxLook";
import { resolveToHex } from "../../lib/color";
import { deterministicJitter } from "../../lib/jitter";
import { glyphColor } from "../../lib/statColor";
import type { ResolvedStatMarks } from "../../lib/statMarks";
import { connectMeansBreaks } from "../../lib/statstage";
import { percentileValue, pointOffset } from "./statBoxLookPaint";
import type { StatDrawData } from "./statRender";
import { slotPlan, type SlotPlan } from "./statRenderSlots";

type BoxDraw = Extract<StatDrawData, { mode: "box" }>;

const planOf = (d: BoxDraw): SlotPlan => slotPlan(d.slots, d.boxes.map((b) => b.label));

/** Per plotted box: does a new line start here? At the first box, after an empty slot, where the nested outer factor changes, and where an
 *  Origin page's sub-group (`AxisSlot.run`) changes: a line joins the boxes inside a group only. */
export function connectBreaks(d: BoxDraw, plan: SlotPlan = planOf(d)): boolean[] {
  const nested = connectMeansBreaks(d.boxes, d.nestLabel);
  const runs = d.slots?.length && d.slots.every((s) => s.run !== undefined && s.run !== "") ? d.slots.map((s) => s.run) : null;
  return nested.map((b, i) => b || plan.gaps[i] === true || (runs !== null && i > 0 && runs[plan.groupSlot[i]] !== runs[plan.groupSlot[i - 1]]));
}

/** The half width of box `i` in slot units: the look's own width, else the slot's. */
const halfOf = (d: BoxDraw, m: ResolvedStatMarks, plan: SlotPlan, i: number): number => {
  const w = lookOf(m.boxLooks, d.boxes[i].label)?.width;
  return w !== undefined ? w / 200 : plan.slots[plan.groupSlot[i]].halfWidth * plan.span;
};

/** Where the points of each box stand, when the plot shows them (the same place `paintLookedPoints` and `drawJitteredPoints` draw them). */
function pointsAt(d: BoxDraw, m: ResolvedStatMarks, plan: SlotPlan): PointAt | null {
  if (m.points !== "all") return null;
  const pts = d.boxes.map((b) => lookOf(m.boxLooks, b.label)?.points);
  return {
    half: d.boxes.map((_, i) => halfOf(d, m, plan, i)), labels: d.boxes.map((b) => b.label),
    where: pts.map((p) => p?.where ?? "over"), jitter: pts.map((p) => p?.jitter ?? m.jitterWidth),
  };
}

/** The connect line of the plot (the "all groups" look's), or null. */
export function boxConnectOf(d: BoxDraw, m: ResolvedStatMarks): ConnectWire | null {
  const c = m.boxLooks?.[ALL_GROUPS]?.connect;
  if (!c || d.boxes.length < 2) return null;
  const plan = planOf(d);
  const colors = c.color === "group" ? d.boxes.map((b, i) => lookOf(m.boxLooks, b.label)?.edgeColor ?? resolveToHex(glyphColor(d.colorLevels, i)) ?? "#000000") : undefined;
  return connectWire(c, connectBreaks(d, plan), pointsAt(d, m, plan), colors);
}

/** The curve beside each box (null: none), or undefined when no box has one. */
export function boxCurvesOf(d: BoxDraw, m: ResolvedStatMarks): (CurveWire | null)[] | undefined {
  if (!m.boxLooks) return undefined;
  const plan = planOf(d);
  const out = d.boxes.map((b, i) => {
    const look = lookOf(m.boxLooks, b.label);
    const base = resolveToHex(glyphColor(d.colorLevels, i)) ?? "#000000";
    return look?.curve ? curveWire(look.curve, base, halfOf(d, m, plan, i)) : null;
  });
  return out.some(Boolean) ? out : undefined;
}

/** The polylines of the connect line, `[plotted index, value]`. */
export function connectPaths(d: BoxDraw, w: ConnectWire, m: ResolvedStatMarks): Path[] {
  if (w.what === "points") return rowPaths(w.breaks, d.boxes.map((_, i) => (d.points?.[i]?.points ?? []).map((p) => [p.rowIndex, p.value] as const)));
  const ys = d.boxes.map((b, i) => {
    if (w.what === "mean") return b.mean;
    if (w.what === "median") return b.median;
    const sorted = (d.points?.[i]?.points ?? []).map((p) => p.value).filter(Number.isFinite).sort((p, q) => p - q);
    return percentileValue(sorted, w.p, m.boxRule?.quantile);
  });
  return linePaths(w.breaks, ys);
}

/** Paints the connect line over the boxes at pixel x `cx[i]`; `unit` px per slot unit (a line of points ends on each drawn point). */
export function paintConnect(ctx: CanvasRenderingContext2D, d: BoxDraw, w: ConnectWire, m: ResolvedStatMarks, cx: readonly number[], vy: (v: number) => number, ink: string, unit = 1): void {
  const at = w.at;
  const xOf = (i: number, row: number | undefined): number =>
    at && row !== undefined ? cx[i] + pointOffset(at.where[i], deterministicJitter(row, at.labels[i]), at.half[i] * unit, at.jitter[i]) : cx[i];
  ctx.save();
  ctx.lineWidth = w.width;
  ctx.setLineDash(w.dash ?? []);
  ctx.lineCap = "butt";
  ctx.lineJoin = "round";
  for (const path of connectPaths(d, w, m)) {
    ctx.strokeStyle = w.colors?.[path[0][0]] ?? w.color ?? ink;
    ctx.beginPath();
    path.forEach(([i, v, row], k) => (k ? ctx.lineTo(xOf(i, row), vy(v)) : ctx.moveTo(xOf(i, row), vy(v))));
    ctx.stroke();
  }
  ctx.restore();
}

/** Paints the curve of the group `values` beside its box: baseline at the box's right edge, `unit` px per slot unit. */
export function paintCurve(ctx: CanvasRenderingContext2D, w: CurveWire, prof: Profile, cx: number, unit: number, vy: (v: number) => number): void {
  if (!prof) return;
  const x0 = cx + w.half * unit;
  const reach = CURVE_REACH * w.half * unit;
  ctx.save();
  ctx.beginPath();
  ctx.moveTo(x0, vy(prof.x[0]));
  prof.x.forEach((v, k) => ctx.lineTo(x0 + prof.h[k] * reach, vy(v)));
  ctx.lineTo(x0, vy(prof.x[prof.x.length - 1]));
  ctx.closePath();
  ctx.globalAlpha = w.fill_alpha;
  ctx.fillStyle = w.fill;
  ctx.fill();
  ctx.globalAlpha = 1;
  ctx.beginPath();
  prof.x.forEach((v, k) => (k ? ctx.lineTo(x0 + prof.h[k] * reach, vy(v)) : ctx.moveTo(x0 + prof.h[k] * reach, vy(v))));
  ctx.strokeStyle = w.color;
  ctx.lineWidth = w.width;
  ctx.setLineDash([]);
  ctx.stroke();
  ctx.restore();
}
