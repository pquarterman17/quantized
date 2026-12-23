// Reflectometry workspace: dragging the selected layer in the sample strip and on the SLD profile. Pure: no React, no store.
//
// Four kinds of handle, all on the SELECTED layer:
//   thickness  its surface-side edge, sideways. The layer whose edge is dragged changes; its neighbour keeps its thickness and
//              everything above shifts (nothing is ever taken from a neighbour).
//   roughness  the width of that same interface (roughness is the interface ABOVE a layer), outwards = rougher.
//   sld        the layer's plateau on the left axis, up or down.
//   msld       the layer's plateau on the magnetic axis, up or down, for the chosen data set, in the unit on show.
//
// A drag writes what typing the same number would: through `setSharedValue` (so a shared value changes for every data set, one of
// a data set's own only for the chosen one, a group's for the group) and never changes fixed/fitted or the limits. A value no
// drag can set (a constraint of the user's, a graded SLD, a drifting period) is refused with one sentence.
// Positions are worked out from the scales as they stood when the press happened, so a scale that moves under the pointer
// cannot change what a pixel means.

import { perAngstromSq, type MagUnit } from "../../../lib/reflMagUnit";
import { orderedGroups } from "../../../lib/reflWsRepeat";
import type { PlotFrame } from "../SmallUPlot";
import { fieldApplies, isPolarized } from "./modelPaneView";
import { readSharing, setSharedValue, valueOf, type Sharing } from "./reflWsSharing";
import { shownValue, storedValue } from "./reflWsCells";
import type { LayerField, SampleId, WsModel, WsParam } from "./reflWsTypes";

export type DragKind = "thickness" | "roughness" | "sld" | "msld";

export const KIND_FIELD: Record<DragKind, LayerField> = { thickness: "thickness", roughness: "roughness", sld: "sld", msld: "msld" };
export const KIND_WORD: Record<DragKind, string> = { thickness: "thickness", roughness: "roughness", sld: "SLD", msld: "magnetic SLD" };
export const KIND_TIP: Record<DragKind, string> = {
  thickness: "Drag sideways: thickness. Layers above move along.",
  roughness: "Drag outwards or inwards: roughness.",
  sld: "Drag up or down: SLD.",
  msld: "Drag up or down: magnetic SLD.",
};

/** What a handle changes, or why it cannot be dragged. */
export type Target = { ok: true; field: LayerField; param: WsParam } | { ok: false; why: string };

const LOCKED = "A constraint you wrote sets this value, so it cannot be dragged.";

/** Can this layer's `kind` be dragged for data set `sample`, and what is its value now? */
export function dragTarget(model: WsModel, layerId: string, kind: DragKind | LayerField, sample: SampleId): Target {
  const at = model.layers.findIndex((l) => l.id === layerId);
  if (at < 0) return { ok: false, why: "That layer is gone." };
  const layer = model.layers[at];
  const n = model.layers.length;
  const field = (KIND_FIELD as Record<string, LayerField>)[kind] ?? (kind as LayerField);
  if (kind === "thickness" && !(at > 0 && at < n - 1)) return { ok: false, why: "The ambient and the substrate have no thickness." };
  if (kind === "roughness" && at === 0) return { ok: false, why: "The ambient has no roughness." };
  if (!fieldApplies(field, at, n)) return { ok: false, why: "That value does not exist for this layer." };
  if ((kind === "msld" || kind === "mangle") && !isPolarized(model)) return { ok: false, why: "Only polarised data has a magnetic SLD." };
  if ((kind === "sld" || kind === "isld") && layer.graded) return { ok: false, why: "This layer's SLD is graded: change its knots in the table." };
  const group = orderedGroups(model.layers, model.repeats).find(({ span }) => at >= span.first && at <= span.last)?.group;
  if (group?.drift?.on && (kind === "thickness" || kind === "roughness")) return { ok: false, why: "The periods of this superlattice drift, so the layer has no single " + (KIND_WORD as Record<string, string>)[kind] + ": change the drift in the table." };
  if (group?.topRoughness && kind === "roughness" && at === orderedGroups(model.layers, model.repeats).find((g) => g.group === group)?.span.first) return { ok: false, why: "This interface's roughness is the superlattice's top roughness: change it in the table." };
  const sharing = readSharing(model, layerId, field);
  if (sharing?.locked) return { ok: false, why: LOCKED };
  const param = valueOf(model, layerId, field, sample);
  return param ? { ok: true, field, param } : { ok: false, why: "That value is not in the model." };
}

/** Whom a drag of this value reaches, for the readout: "" with one data set, else " · all data sets", " · its group" or
 *  " · this data set only" (a value of its own). */
export function scopeNote(model: WsModel, layerId: string, kind: DragKind, sample: SampleId): string {
  return scopeOfSharing(readSharing(model, layerId, KIND_FIELD[kind]), sample);
}

/** The same, from how a value is already read (see `readSharing`). */
export function scopeOfSharing(s: Sharing | null, sample: SampleId): string {
  if (!s || s.sets.length < 2) return "";
  if (s.structure === "shared") return " · all data sets";
  const mates = s.sets.filter((x) => s.leaders[x] === s.leaders[sample]).length;
  return s.structure === "groups" && mates > 1 ? " · its group" : " · this data set only";
}

// ── pixels and values ───────────────────────────────────────────────────────

/** The scales a drag is measured in: the plot area's pixels and the ranges it showed. */
export interface Axes {
  left: number;
  top: number;
  width: number;
  height: number;
  min: number;
  max: number;
  y: readonly [number, number];
  y2?: readonly [number, number];
}

export function axesOf(frame: PlotFrame | null): Axes | null {
  if (!frame || !frame.y || !(frame.width > 0) || !(frame.height > 0) || !(frame.max > frame.min)) return null;
  return { left: frame.left, top: frame.top, width: frame.width, height: frame.height, min: frame.min, max: frame.max, y: frame.y, ...(frame.y2 ? { y2: frame.y2 } : {}) };
}

export const xOf = (a: Axes, depth: number): number => a.left + ((depth - a.min) / (a.max - a.min)) * a.width;
export const depthAt = (a: Axes, px: number): number => a.min + ((px - a.left) / a.width) * (a.max - a.min);
const range = (a: Axes, axis: 0 | 1): readonly [number, number] => (axis === 1 && a.y2 ? a.y2 : a.y);
export const yOf = (a: Axes, v: number, axis: 0 | 1): number => {
  const [lo, hi] = range(a, axis);
  return a.top + ((hi - v) / (hi - lo)) * a.height;
};
export const valueAtY = (a: Axes, py: number, axis: 0 | 1): number => {
  const [lo, hi] = range(a, axis);
  return hi - ((py - a.top) / a.height) * (hi - lo);
};
/** Å per px along the depth axis, and plot-axis units per px up the given axis. */
export const depthPerPx = (a: Axes): number => (a.max - a.min) / a.width;
export const unitsPerPx = (a: Axes, axis: 0 | 1): number => (range(a, axis)[1] - range(a, axis)[0]) / a.height;

/** The value a drag reaches, from the value at the press and how far the pointer moved (px, positive right and down). `side` is
 *  the roughness arrow (-1 left of the interface, 1 right of it). Stored units (Å, Å⁻²), never below zero where it cannot be. */
export function draggedValue(kind: DragKind, start: number, dx: number, dy: number, a: Axes, unit: MagUnit, side: -1 | 1 = 1): number {
  switch (kind) {
    case "thickness":
      return Math.max(0, start + dx * depthPerPx(a));
    case "roughness":
      return Math.max(0, start + side * dx * depthPerPx(a));
    case "sld":
      return start - dy * unitsPerPx(a, 0) * 1e-6;
    case "msld":
      return start - (dy * unitsPerPx(a, 1)) / perAngstromSq(unit);
  }
}

/** A value to the precision the table shows it (what typing the number would store). */
export function typedValue(field: LayerField, v: number, unit: MagUnit): number {
  const s = shownValue(field, v, unit);
  return storedValue(field, s, unit);
}

/** Keep a value inside the limits it is fitted between (typing outside them is the engine's to refuse; a drag stops at them). */
export function withinLimits(p: WsParam, v: number): number {
  const lo = p.min ?? -Infinity;
  const hi = p.max ?? Infinity;
  return Math.min(hi, Math.max(lo, v));
}

/** The model with the dragged value written: exactly what typing the number in the table does. */
export function writeDrag(model: WsModel, layerId: string, field: LayerField, sample: SampleId, value: number): WsModel {
  return setSharedValue(model, layerId, field, sample, { value });
}

/** One keyboard step in stored units: 2 px of the scale on show, or 20 px with Shift. */
export function keyStep(kind: DragKind, a: Axes, unit: MagUnit, coarse: boolean): number {
  const px = coarse ? 20 : 2;
  return kind === "thickness" || kind === "roughness" ? px * depthPerPx(a) : kind === "sld" ? px * unitsPerPx(a, 0) * 1e-6 : (px * unitsPerPx(a, 1)) / perAngstromSq(unit);
}

// ── which handle is meant ───────────────────────────────────────────────────

export interface Hit {
  id: string;
  kind: DragKind;
  /** The roughness arrow (-1 or 1). */
  side?: -1 | 1;
  /** The handle as a segment, px of the plot box: a plateau is its bar, the thickness edge its line, an arrow a short stroke. */
  ax: number;
  ay: number;
  bx: number;
  by: number;
}

const PRIORITY: DragKind[] = ["thickness", "roughness", "sld", "msld"];

function distance(h: Hit, x: number, y: number): number {
  const dx = h.bx - h.ax;
  const dy = h.by - h.ay;
  const len2 = dx * dx + dy * dy;
  const t = len2 === 0 ? 0 : Math.min(1, Math.max(0, ((x - h.ax) * dx + (y - h.ay) * dy) / len2));
  return Math.hypot(x - (h.ax + t * dx), y - (h.ay + t * dy));
}

/** The handle a pointer means: the one NEAREST to it (its bar, line or arrow, not a box), within `slop` px. Where two are as
 *  near, the first in the order thickness, roughness, SLD, magnetic SLD wins, so the choice never flickers. */
export function pickHandle<T extends Hit>(hits: readonly T[], x: number, y: number, slop = 7): T | null {
  let best: { h: T; d: number } | null = null;
  for (const h of hits) {
    const d = distance(h, x, y);
    if (d > slop) continue;
    if (!best || d < best.d - 0.5 || (Math.abs(d - best.d) <= 0.5 && PRIORITY.indexOf(h.kind) < PRIORITY.indexOf(best.h.kind))) best = { h, d };
  }
  return best?.h ?? null;
}
