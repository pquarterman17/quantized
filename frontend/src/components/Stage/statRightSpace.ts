// A box / violin draw with some groups on a right-hand Y axis (F-967; `lib/statRightAxis`). Both axes are linear, so the
// groups on the right are mapped ONTO the left axis' span with one affine map (every quartile, whisker, kernel point,
// summary and raw point commutes with it) and the painters draw the plot as they always did, on one frame; the right axis
// is then ticked from its own span (`statRightAxis.ts`). The draw keeps the groups' true stats (`right.trueBoxes`) for the
// readouts. The export applies the same map on the server (`calc.figure_stat_right_axis`) from the wire built here.

import { mapSpan, type RightAxisDraw, type RightAxisPicks } from "../../lib/statRightAxis";
import { mergeLim } from "../../lib/statAxisView";
import type { BoxStat } from "../../lib/statstage";
import { boxValueDomain, drawMarks, violinValueDomain } from "./statDrawMarks";
import type { StatDrawData } from "./statRender";

/** Why this draw cannot carry a right axis (null: it can). The brackets and letters stand at heights in the units of ONE axis, and a
 *  log or reversed value axis is not the linear map the right axis is drawn with. */
export function rightRefusal(draw: StatDrawData | null): string | null {
  if (!draw || (draw.mode !== "box" && draw.mode !== "violin")) return null;
  const c = draw.comparisons;
  if (c && (c.brackets.length > 0 || c.letters.length > 0)) return "significance marks stand on one axis: turn them off to draw a right axis";
  const y = draw.axes?.y;
  if (y && (y.scale !== "linear" || y.reversed)) return "a right axis needs a linear, unreversed value axis";
  if (draw.pageMarks?.brackets.length) return "the page's brackets stand on one axis: delete them to draw a right axis";
  return null;
}

const finiteDom = (d: [number, number]): boolean => Number.isFinite(d[0]) && Number.isFinite(d[1]) && d[1] > d[0];

/** `draw` with the groups `idx` mapped onto the left span and `right` set; `draw` itself when it has nothing to do or cannot. */
export function withRightAxis(draw: StatDrawData | null, idx: readonly number[], picks: RightAxisPicks | undefined): StatDrawData | null {
  if (!draw || (draw.mode !== "box" && draw.mode !== "violin") || idx.length === 0 || draw.right || rightRefusal(draw)) return draw;
  const groups = draw.mode === "box" ? draw.boxes : draw.violins;
  const on = new Set(idx.filter((i) => i >= 0 && i < groups.length));
  if (on.size === 0) return draw;
  const m = drawMarks(draw);
  const subset = <T,>(xs: readonly T[], keep: (i: number) => boolean): T[] => xs.filter((_, i) => keep(i));
  const domainOf = (keep: (i: number) => boolean): [number, number] =>
    draw.mode === "box"
      ? boxValueDomain(subset(draw.boxes, keep), m)
      : violinValueDomain({ ...draw, violins: subset(draw.violins, keep), boxes: draw.boxes ? subset(draw.boxes, keep) : draw.boxes }, m);
  const onRight = (i: number) => on.has(i);
  const onLeft = (i: number) => !on.has(i);
  const R: [number, number] = picks?.rightRange ?? domainOf(onRight);
  const hasLeft = groups.some((_, i) => onLeft(i));
  const L: [number, number] = draw.view?.y ?? mergeLim(hasLeft ? domainOf(onLeft) : R, draw.axes?.y.lim ?? null);
  if (!finiteDom(L) || !finiteDom(R)) return draw;
  const f = (v: number) => mapSpan(v, R, L);
  const k = (L[1] - L[0]) / (R[1] - R[0]);
  const box = (b: BoxStat, i: number): BoxStat =>
    !on.has(i) ? b : {
      ...b, q1: f(b.q1), median: f(b.median), q3: f(b.q3), iqr: b.iqr * k, whislo: f(b.whislo), whishi: f(b.whishi), mean: f(b.mean),
      ...(b.sem !== undefined ? { sem: b.sem * k } : {}), ...(b.sd !== undefined ? { sd: b.sd * k } : {}),
      ...(b.ciLo !== undefined ? { ciLo: f(b.ciLo) } : {}), ...(b.ciHi !== undefined ? { ciHi: f(b.ciHi) } : {}), fliers: b.fliers.map(f),
    };
  const points = draw.points?.map((g, i) => (on.has(i) ? { ...g, points: g.points.map((p) => ({ ...p, value: f(p.value) })) } : g));
  const right: RightAxisDraw = {
    idx: [...on].sort((a, b) => a - b), lim: R, title: picks?.rightTitle ?? "", trueBoxes: draw.boxes ?? [],
    ...(picks?.rightStep ? { step: picks.rightStep } : {}),
  };
  const view = { ...draw.view, y: L };
  if (draw.mode === "box") return { ...draw, boxes: draw.boxes.map(box), ...(points ? { points } : {}), view, right };
  return {
    ...draw, view, right, ...(points ? { points } : {}),
    violins: draw.violins.map((v, i) => (on.has(i) ? { ...v, x: v.x.map(f), quartiles: v.quartiles.map(f) as [number, number, number] } : v)),
    ...(draw.boxes ? { boxes: draw.boxes.map(box) } : {}),
  };
}

/** The wire of a draw's right axis, parallel to the plotted groups AS EXPORTED (`onAxis` reorders / pads them); nothing without one. */
export function rightAxisWire(draw: StatDrawData | null, onAxis: <T>(per: readonly T[], empty: T) => T[]): { on: boolean[]; lim: [number, number]; title: string; step?: number } | null {
  if (!draw || (draw.mode !== "box" && draw.mode !== "violin") || !draw.right) return null;
  const n = draw.mode === "box" ? draw.boxes.length : draw.violins.length;
  const flags = Array.from({ length: n }, (_, i) => draw.right?.idx.includes(i) === true);
  const r = draw.right;
  return { on: onAxis(flags, false), lim: r.lim, title: r.title, ...(r.step ? { step: r.step } : {}) };
}
