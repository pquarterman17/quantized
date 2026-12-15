// Where a note or a drawn shape stands on a statistics plot: the map from Origin's data units to the pixels of the plot the canvas
// painted, and back. One map for the screen layer (`statNoteHost`) and the export wire (`statNoteWire`).
//
//  - A categorical plot (box, violin, strip, bar) is Origin's category axis: the slots stand at 1, 2, 3 ..., the axis runs 0.5 to N + 0.5
//    (`x_from` / `x_to` of an imported page), so a slot's own place is `0.5 + cx * N` (`statRenderSlots`), also for the page's own box pitch.
//  - A numeric plot (histogram, Q-Q, CDF) reads x and y through the axes the painter drew (`statAxisPaint.captureAxes`): typed range,
//    reversed, log, ln and log2 all hold because the map goes through the DRAWN domain, never a copy of the setting.
//  - Anything else (a facet grid, a marginal plot, a ridgeline, a Pareto chart ...) has no map: `why` says so and the layer draws nothing.
import { noteRatio } from "../../lib/originTextSize";
import { onScale } from "./statAxisPaint";
import type { DrawnAxis } from "./statAxisPaint";
import type { StatDrawData, StatPainted } from "./statRender";
import { slotPlan } from "./statRenderSlots";
import type { StatScale } from "../../lib/statAxisView";

export interface NoteFrame {
  /** The plot rectangle, CSS px in the canvas host. */
  rect: { x: number; y: number; w: number; h: number };
  /** The plot's tick-label size, px: the notes' base font. */
  tick: number;
  /** The plot's axis-title size, px. */
  title: number;
  /** The category axis' slot keys in order (null: x is numeric). */
  keys: string[] | null;
  /** Where each slot's box stands in slot units (`AxisSlot.x`), when the boxes do not stand at 1, 2, 3 ... (a gap between groups). */
  xs?: number[];
  xPx: (v: number) => number;
  xVal: (px: number) => number;
  yPx: (v: number) => number;
  yVal: (px: number) => number;
  /** A log, ln or log2 axis (a value at or below zero has no place on it). */
  xLog: boolean;
  yLog: boolean;
}

const CATEGORICAL = new Set(["box", "violin", "strip", "bar"]);
const NUMERIC = new Set(["histogram", "qq", "cdf"]);

/** A slot's identity for the notes: its column (`ch:<n>`, which a rename leaves alone), else its label. The stage's own keys are not used for a
 *  group axis: a bar draw has none until the axis is threaded, and an identity that differs between two draws of one plot would hide every note. */
export const keyOf = (key: string | undefined, label: string): string => (key?.startsWith("ch:") ? key : `label:${label}`);

/** The key of every slot of the drawn category axis, in axis order: the slot's own key, else its label. */
function slotKeys(d: Extract<StatDrawData, { mode: "box" | "violin" | "strip" | "bar" }>): { keys: string[]; cx: number[]; span: number; xs?: number[] } {
  if (d.mode === "bar") {
    const groups = d.data.groups;
    return { keys: groups.map((g, i) => keyOf(d.slots?.[i]?.key, g.label)), cx: groups.map((_, i) => (i + 0.5) / groups.length), span: groups.length };
  }
  const labels = d.mode === "box" ? d.boxes.map((b) => b.label) : d.mode === "violin" ? d.violins.map((v) => v.label) : d.boxes.map((b) => b.label);
  const plan = slotPlan(d.slots, labels);
  const xs = d.slots?.every((s) => typeof s.x === "number") ? d.slots.map((s) => s.x as number) : undefined;
  return { keys: plan.slots.map((_, i) => keyOf(d.slots?.[i]?.key, plan.labels[i] ?? "")), cx: plan.slots.map((s) => s.cx), span: plan.span, ...(xs && plan.span !== xs.length ? { xs } : {}) };
}

/** One axis as a pair of functions over `[a, b]` pixels: `lo` to `hi` in its scale, `reversed` running it backwards. */
function axisMap(axis: DrawnAxis, scale: StatScale, a: number, b: number): { to: (v: number) => number; from: (px: number) => number } {
  const [d0, d1] = axis.reversed ? [axis.domain[1], axis.domain[0]] : axis.domain;
  const [t0, t1] = [onScale(scale, d0), onScale(scale, d1)];
  const back = (t: number) => (scale === "linear" ? t : scale === "log" ? 10 ** t : scale === "ln" ? Math.exp(t) : 2 ** t);
  return {
    to: (v) => a + ((onScale(scale, v) - t0) / (t1 - t0)) * (b - a),
    from: (px) => back(t0 + ((px - a) / (b - a)) * (t1 - t0)),
  };
}

/** The map of the plot `painted` over `data`, or why it has none. */
export function noteFrame(data: StatDrawData | null, painted: StatPainted | null): NoteFrame | { why: string } {
  if (!data || !painted) return { why: "" };
  const { rect } = painted;
  const view = data.axes;
  const yAxis = painted.axes.y;
  if (!yAxis && data.mode !== "histogram") return { why: "" };
  const yScale = view?.y.scale ?? "linear";
  const tick = rect.t?.tick ?? 12;
  const y = yAxis ? axisMap(yAxis, yScale, rect.y + rect.h, rect.y) : null;
  if (!y) return { why: "" };
  const base = { rect: { x: rect.x, y: rect.y, w: rect.w, h: rect.h }, tick, title: rect.t?.title ?? tick + 3, yPx: y.to, yVal: y.from, yLog: yScale !== "linear" };
  if (CATEGORICAL.has(data.mode)) {
    const { keys, span, xs } = slotKeys(data as Extract<StatDrawData, { mode: "box" | "violin" | "strip" | "bar" }>);
    const n = span; // the axis runs 0.5 .. 0.5 + span (the slot count unless the user set a gap between groups)
    if (keys.length < 1) return { why: "" };
    return { ...base, keys, ...(xs ? { xs } : {}), xLog: false, xPx: (v) => rect.x + ((v - 0.5) / n) * rect.w, xVal: (px) => 0.5 + ((px - rect.x) / rect.w) * n };
  }
  const xAxis = painted.axes.x;
  if (!NUMERIC.has(data.mode) || !xAxis) return { why: `Notes and shapes are not drawn on a ${data.mode} plot` };
  const xScale = view?.x.scale ?? "linear";
  const x = axisMap(xAxis, xScale, rect.x, rect.x + rect.w);
  return { ...base, keys: null, xLog: xScale !== "linear", xPx: x.to, xVal: x.from };
}

/** An imported note's size in CSS px on a statistics plot: FIXED (`lib/originTextSize.ts`), THIS plot's tick size times the note's ratio to Origin's tick
 *  size as stored, so Origin's letters keep their place among the plot's own texts at the app's sizes. `undefined` for any other note (a size the user set
 *  wins; a note Origin did not size keeps the plot's own note size). */
export function noteSizePx(a: { size?: number; look?: { pt?: number; fw?: number; tk?: number; tp?: number } }, tick: number): number | undefined {
  const ratio = a.size ? undefined : noteRatio(a.look);
  return ratio === undefined ? undefined : tick * ratio;
}

export const hasFrame = (f: NoteFrame | { why: string }): f is NoteFrame => "rect" in f;
