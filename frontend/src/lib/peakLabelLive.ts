// "Label peaks" read off the live plot: where each curve's tip is, how wide each text is (measured at the plot's own note font,
// the same `annotationLayout` the canvas draws with), where the drawn curves (lib/plotInk) and the legend really are. The dot of
// every label goes at its peak (X the centre, Y the data curve there); lib/peakLabelFit.ts picks the one orientation for the set.

import type uPlot from "uplot";

import { annotationBox, annotationLayout, type AnnotationLayout } from "./annotationGeometry";
import { chooseOrientation, InkIndex, type LabelBoxes, type Rect } from "./peakLabelFit";
import { plotInk } from "./plotInk";
import { turnPoint } from "./noteRotate";
import type { Annotation } from "./types";

export interface LiveLabel { text: string; center: number; dip: boolean }

export interface LivePlan {
  /** Per label, in order: the note to add (dot position and, for vertical text, its turn), or null (left out). */
  notes: ({ x: number; y: number; rot?: number } | null)[];
  orientation: "horizontal" | "vertical";
  leftOut: number;
}

const OVERLAYS = /^(peaks|baseline|fit)/i;

/** The series the labels name: the first one shown that is data, not an analysis overlay. */
function dataSeries(u: uPlot): number {
  for (let k = 1; k < u.series.length; k++) {
    const s = u.series[k]!;
    if (s.show !== false && !OVERLAYS.test(String(s.label ?? ""))) return k;
  }
  return 0;
}

/** The curve's y at x = `c`, interpolated between the two samples that bracket it (null when none does). */
export function curveAt(xs: ArrayLike<number | null>, ys: ArrayLike<number | null | undefined>, c: number): number | null {
  for (let i = 0; i + 1 < xs.length; i++) {
    const a = xs[i];
    const b = xs[i + 1];
    const ya = ys[i];
    const yb = ys[i + 1];
    if (a == null || b == null || ya == null || yb == null) continue;
    if ((a - c) * (b - c) <= 0) return b === a ? ya : ya + ((yb - ya) * (c - a)) / (b - a);
  }
  return null;
}

function rectOf(l: AnnotationLayout): Rect {
  const b = annotationBox(l);
  const corners = [{ x: b.left, y: b.top }, { x: b.left + b.width, y: b.top }, { x: b.left, y: b.top + b.height }, { x: b.left + b.width, y: b.top + b.height }];
  const pts = l.rot && l.pivot ? corners.map((p) => turnPoint(p, l.pivot!, l.rot!)) : corners;
  return { x0: Math.min(...pts.map((p) => p.x)), x1: Math.max(...pts.map((p) => p.x)), y0: Math.min(...pts.map((p) => p.y)), y1: Math.max(...pts.map((p) => p.y)) };
}

/** The exported figure is smaller than the plot on screen and its text is not, so a note takes a larger share of it. Measured on the
 *  default figure (6.4 x 4.3 in, 10 pt) against a 770 x 660 px plot: text 1.16 x wider and 1.4 x taller as a share of the frame
 *  when upright, 1.6 x longer along y and as thick when turned. A box is judged at that size as well, about its dot, so a label that
 *  is clear on screen is clear in the figure too (a figure sized or lettered very differently can still differ). */
const EXPORT_GROWTH = { horizontal: { x: 1.3, y: 1.4 }, vertical: { x: 1, y: 1.9 } } as const;

function inExport(r: Rect, dot: { x: number; y: number }, how: "horizontal" | "vertical"): Rect {
  const g = EXPORT_GROWTH[how];
  return { x0: dot.x + (r.x0 - dot.x) * g.x, x1: dot.x + (r.x1 - dot.x) * g.x, y0: dot.y + (r.y0 - dot.y) * g.y, y1: dot.y + (r.y1 - dot.y) * g.y };
}

const noteOf = (x: number, y: number, text: string, rot?: number): Annotation =>
  ({ id: "peak-label-probe", x, y, text, ...(rot ? { look: { rot } } : {}) }) as Annotation;

/** The plot's ink in canvas px, without the peak markers (their own cells would sit under every label's first pixel). */
function inkIndex(u: uPlot): InkIndex | null {
  const hidden = u.series.filter((s) => s.label === "peaks" && s.show !== false);
  hidden.forEach((s) => { s.show = false; });
  let ink;
  try { ink = plotInk(u); } finally { hidden.forEach((s) => { s.show = true; }); }
  if (!ink?.frame) return null;
  const { left, top, width, height } = u.bbox;
  return new InkIndex(ink.x.map((f) => left + f * width), ink.y.map((f) => top + f * height), 4 * (width / ink.frame.w));
}

function legendRect(u: uPlot): Rect | null {
  const over = u.over?.getBoundingClientRect();
  const legend = u.root?.parentElement?.parentElement?.querySelector(".qzk-legend");
  if (!over || !legend || over.width <= 0) return null;
  const r = legend.getBoundingClientRect();
  if (r.width <= 0 || r.right <= over.left || r.left >= over.right || r.bottom <= over.top || r.top >= over.bottom) return null;
  const k = u.bbox.width / over.width;
  return { x0: u.bbox.left + (r.left - over.left) * k, y0: u.bbox.top + (r.top - over.top) * k, x1: u.bbox.left + (r.right - over.left) * k, y1: u.bbox.top + (r.bottom - over.top) * k };
}

/** The plan for `labels` on plot `u`, or null when the plot cannot answer (no size, no curve, a turned or off-scale view). */
export function planLiveLabels(u: uPlot, labels: readonly LiveLabel[]): LivePlan | null {
  const k = dataSeries(u);
  const ink = inkIndex(u);
  if (!k || !ink || u.scales.x?.ori === 1 || typeof u.valToPos !== "function") return null;
  const xs = u.data[0] as ArrayLike<number | null>;
  const ys = u.data[k] as ArrayLike<number | null | undefined>;
  const font = String((u.axes[1] as { font?: unknown } | undefined)?.font ?? (u.axes[0] as { font?: unknown } | undefined)?.font ?? "12px sans-serif");
  const frame: Rect = { x0: u.bbox.left, y0: u.bbox.top, x1: u.bbox.left + u.bbox.width, y1: u.bbox.top + u.bbox.height };
  const tips = labels.map((l) => ({ l, y: curveAt(xs, ys, l.center) }));
  const boxes: (LabelBoxes | null)[] = tips.map(({ l, y }) => {
    if (y == null) return null;
    const h = annotationLayout(u, noteOf(l.center, y, l.text), font);
    const v = annotationLayout(u, noteOf(l.center, y, l.text, l.dip ? 270 : 90), font);
    const dot = { x: h?.px ?? 0, y: h?.py ?? 0 };
    return h && v ? { horizontal: inExport(rectOf(h), dot, "horizontal"), vertical: inExport(rectOf(v), dot, "vertical") } : null;
  });
  const real = boxes.map((b, i) => (b ? i : -1)).filter((i) => i >= 0);
  if (real.length === 0) return null;
  const dotX = (i: number): number => u.valToPos(labels[i]!.center, "x", true);
  const order = [...real].sort((a, b) => dotX(a) - dotX(b));
  const dummy: LabelBoxes = { horizontal: frame, vertical: frame };
  const choice = chooseOrientation(boxes.map((b) => b ?? dummy), order, { ink, legend: legendRect(u), frame });
  const notes = tips.map(({ l, y }, i) => {
    if (y == null || !boxes[i] || !choice.keep[i]) return null;
    return { x: l.center, y, ...(choice.orientation === "vertical" ? { rot: l.dip ? 270 : 90 } : {}) };
  });
  const leftOut = notes.filter((n) => n === null).length;
  return { notes, orientation: choice.orientation, leftOut };
}
