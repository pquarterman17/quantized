// Where a Stat plot's inset box goes: the box's plot area must land on `PlotView.inset.at` (fractions
// of the main plot's frame), as the export's inset axes do, so the box is laid out around that rect
// by the chrome the painter itself puts around its plot (`statRender.plotRect`).

import { insetBoxRect, type Gutters, type PxRect } from "../../lib/inset";
import type { InsetView } from "../../lib/plotview";
import { plotRect, type StatDrawData } from "./statRender";

/** The inset box's padding, its header row and the canvas host's own inset (`StatStageCanvas`), px. */
export const BOX_PAD = 6;
export const HEADER = 22;
export const HOST_INSET = 8;

/** The main plot's frame within a stage `w` x `h` px, whose canvas host sits `HOST_INSET` in. */
export function mainFrame(w: number, h: number, d: StatDrawData): PxRect {
  const r = plotRect(Math.max(1, w - 2 * HOST_INSET), Math.max(1, h - 2 * HOST_INSET), d);
  return { left: HOST_INSET + r.x, top: HOST_INSET + r.y, width: r.w, height: r.h };
}

/** The chrome around the inset's plot area for a plot area of `pw` px wide: the box's padding, its
 *  header, the canvas host's inset and the painter's own margins (axis labels, a wrapped category
 *  axis). The margins do not depend on the height; the bottom one depends on the width (label
 *  wrapping), hence the second pass. */
export function insetGutters(d: StatDrawData, pw: number): Gutters {
  let w = pw + 80;
  w += pw - plotRect(w, 1000, d).w;
  const r = plotRect(w, 1000, d);
  return {
    l: BOX_PAD + HOST_INSET + r.x,
    t: HEADER + HOST_INSET + r.y,
    r: BOX_PAD + HOST_INSET + (w - r.x - r.w),
    b: BOX_PAD + HOST_INSET + (1000 - r.y - r.h),
  };
}

/** The inset box's rect in stage px, or null for a degenerate frame. */
export function insetBox(d: StatDrawData, frame: PxRect, at: InsetView["at"]): PxRect | null {
  if (!(frame.width > 0 && frame.height > 0)) return null;
  return insetBoxRect(frame, at, insetGutters(d, at[2] * frame.width));
}
