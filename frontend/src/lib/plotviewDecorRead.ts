// Reading stored plot decorations (inset, axis-title offsets and styles) from a `.dwk` or template. Split out of `plotviewDecor.ts`: only lazy readers call it.

import { fontStyleOrNull, isRange, type InsetView } from "./plotviewDecor";
import type { AxisLabelOffsets, AxisLabelStyles } from "./types";

/** A persisted inset, or null (absent or malformed = no saved inset, so an
 *  older `.dwk` opens unchanged): finite x and y pairs (y may be absent) and a
 *  finite placement. Kept this small because it is eager: the lazy readers
 *  order-check the pairs and clamp the placement into the frame
 *  (`lib/inset.clampAt` / `insetWire`), so neither the screen nor the export
 *  ever draws a malformed one. */
export function sanitizeInset(v: unknown): InsetView | null {
  const o = v as InsetView | null;
  const at = o?.at;
  return o && isRange(o.x) && Array.isArray(at) && at.length === 4 && at.every(Number.isFinite)
    ? { x: o.x, y: isRange(o.y) ? o.y : null, ...(isRange(o.y2) && { y2: o.y2 }), yZoom: !!o.yZoom, at, lines: o.lines !== false, ...(typeof o.stat === "string" && o.stat !== "" && { stat: o.stat }) }
    : null;
}

/** Per-axis title offsets from a persisted view: keep only x/y/y2 keys whose
 *  value is a finite 2-tuple, each px clamped to a sane range so a stale/hand-
 *  edited `.dwk` can't fling a title far off-screen (mirrors `legendXYOrNull`'s
 *  clamp-not-drop convention). */
export function axisLabelOffsetsOrDefault(v: unknown): AxisLabelOffsets {
  const out: AxisLabelOffsets = {};
  if (!v || typeof v !== "object") return out;
  const clamp = (n: number) => Math.max(-2000, Math.min(2000, n));
  for (const k of ["x", "y", "y2"] as const) {
    const o = (v as Record<string, unknown>)[k];
    if (isRange(o)) out[k] = [clamp(o[0]), clamp(o[1])];
  }
  return out;
}

/** Per-axis title styles from a persisted view: keep only x/y/y2 keys with a
 *  sane subset of {size (clamped 6..96 px), italic, bold}; drop empties. */
export function axisLabelStylesOrDefault(v: unknown): AxisLabelStyles {
  const out: AxisLabelStyles = {};
  if (!v || typeof v !== "object") return out;
  for (const k of ["x", "y", "y2", "top"] as const) {
    const style = fontStyleOrNull((v as Record<string, unknown>)[k]);
    if (style) out[k] = style;
  }
  return out;
}
