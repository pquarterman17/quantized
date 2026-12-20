// "Label peaks" read off the live plot: where each curve's tip is, how wide each text is (measured at the plot's own note font,
// the same `annotationLayout` the canvas draws with), where the drawn curves (lib/plotInk) and the legend really are. The dot of
// every label goes at its peak (X the centre, Y the data curve there); lib/peakLabelFit.ts picks the one orientation for the set.

import type uPlot from "uplot";

import { annotationLayout } from "./annotationGeometry";
import { noteFrameBoxes } from "./legendAutoPlace";
import { frameObstacles } from "./legendObstacles";
import { InkIndex, type Rect } from "./peakLabelFit";
import { placeSet, type PeakIn } from "./peakLabelPlace";
import { plotInk } from "./plotInk";
import type { Annotation } from "./types";

export interface LiveLabel { text: string; center: number; dip: boolean; /** height over its own background, magnitude */ strength: number }

/** One placed label: where its dot goes (the peak's own tip) and, for text that is not at its usual place, the note's look. */
export interface LiveNote { x: number; y: number; look: { rot?: 90; dx?: number; dy?: number; auto: number } }

export interface LivePlan {
  /** Per label, in order: the note to add, or null (left out). */
  notes: (LiveNote | null)[];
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

const noteOf = (x: number, y: number, text: string): Annotation => ({ id: "peak-label-probe", x, y, text }) as Annotation;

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

/** What else is drawn over the plot that text must not cover, in canvas px: every note (a fit-result box and notes the user wrote
 *  included), the results table, insets and images (`[data-layer-kind]`). The labels being laid out are not drawn yet, so they are not here. */
function obstacleRects(u: uPlot): Rect[] {
  const over = u.over;
  const stage = u.root?.parentElement?.parentElement;
  const w = over?.getBoundingClientRect().width ?? 0;
  if (!over || !stage || w <= 0) return [];
  const k = u.bbox.width / w;
  return frameObstacles(stage, over, noteFrameBoxes(u)).map((b) => ({ x0: u.bbox.left + b.x0 * k, y0: u.bbox.top + b.y0 * k, x1: u.bbox.left + b.x1 * k, y1: u.bbox.top + b.y1 * k }));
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
  const kept = tips.map((t, i) => (t.y == null ? -1 : i)).filter((i) => i >= 0);
  if (kept.length === 0) return null;
  const peaks: PeakIn[] = [];
  for (const i of kept) {
    const { l, y } = tips[i]!;
    const lay = annotationLayout(u, noteOf(l.center, y!, l.text), font);
    if (!lay) return null;
    peaks.push({ x: lay.px, y: lay.py, dip: l.dip, strength: l.strength, w: lay.textWidth, h: lay.lineHeight });
  }
  const em = peaks[0]!.h / 1.3; // one font px
  const plan = placeSet(peaks, { frame, ink, legend: legendRect(u), obstacles: obstacleRects(u) });
  const notes: (LiveNote | null)[] = new Array(labels.length).fill(null);
  kept.forEach((i, n) => {
    const got = plan.placed[n];
    const { l, y } = tips[i]!;
    if (!got) return;
    const auto = (l.dip ? -1 : 1) * Math.max(l.strength, 1e-12); // signed: the export knows a dip
    notes[i] = { x: l.center, y: y!, look: got.rot === 90 ? { rot: 90, dx: round(got.dx / em), dy: round(got.dy / em), auto } : { auto } };
  });
  return { notes, orientation: plan.orientation, leftOut: labels.length - notes.filter((n) => n !== null).length };
}

const round = (v: number): number => Math.round(v * 1000) / 1000;
