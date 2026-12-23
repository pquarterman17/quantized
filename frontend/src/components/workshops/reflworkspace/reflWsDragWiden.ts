// Reflectometry workspace: the scale a drag holds still, and the one calm step that widens it. The plot's ranges are held from the
// first movement so nothing runs under the pointer; but a drag that carries the edge (or a plateau) out to the end of the held
// range would lose its handle, so when the dragged thing comes within a few percent of an end, that end moves out once, by a
// quarter of the range. What a pixel means for the running drag does NOT change: values are worked out from the scales as they
// were at the press (reflWsDrag.draggedValue), only the view makes room. Pure.

import { perAngstromSq, type MagUnit } from "../../../lib/reflMagUnit";
import type { DragKind } from "./reflWsDrag";
import type { Frozen } from "./reflWsDragState";
import { stripOf } from "./reflWsStrip";
import type { SampleId, WsModel } from "./reflWsTypes";

/** Within this share of the range from an end, the end moves out. */
export const NEAR = 0.04;
/** ... by this share of the range. */
export const ROOM = 0.25;

export type Axis = "x" | "y" | "y2";

/** The range with the end that `v` has come near (or passed) moved out in one step; null when `v` is comfortably inside. */
export function widened(f: Frozen, axis: Axis, v: number): Frozen | null {
  const r = axis === "x" ? f.x : axis === "y" ? f.y : f.y2;
  if (!r) return null;
  const [lo, hi] = r;
  const span = hi - lo;
  let next: [number, number] | null = null;
  if (v > hi - NEAR * span) next = [lo, v + ROOM * span];
  else if (v < lo + NEAR * span) next = [v - ROOM * span, hi];
  if (!next) return null;
  return axis === "x" ? { ...f, x: next } : axis === "y" ? { ...f, y: next } : { ...f, y2: next };
}

/** Where the dragged thing is now, on the axis it lives on, in that axis's own units. */
export function probeOf(model: WsModel, layerId: string, kind: DragKind, sample: SampleId, value: number, unit: MagUnit): { axis: Axis; v: number } | null {
  if (kind === "sld") return { axis: "y", v: value * 1e6 };
  if (kind === "msld") return { axis: "y2", v: value * perAngstromSq(unit) };
  const seg = stripOf(model.layers, model.repeats, sample).layers.find((l) => l.layerId === layerId);
  if (!seg || !Number.isFinite(seg.to)) return null;
  // The surface-side interface; a rough interface also takes the room of its own width.
  return { axis: "x", v: kind === "roughness" ? seg.to + 2 * value : seg.to };
}
