// Which axis a point on a statistics canvas is on, for a double-click that opens the Axis popup: the band left of the
// plot rectangle (tick labels and the rotated title) is the vertical axis, the band under it (tick or group labels
// and the title) the horizontal one. Inside the plot, and in a corner, is neither. Pure; the rectangle is the one the
// painter used (`statRender.plotRect`), so the click and the picture cannot disagree.

import type { StatAxisId } from "../../lib/statAxisFields";

interface Box {
  x: number;
  y: number;
  w: number;
  h: number;
}

/** "y" or "x" for a point (px, py) on a `width` x `height` canvas whose plot rectangle is `rect`; null otherwise. */
export function axisAtPoint(rect: Box, width: number, height: number, px: number, py: number): Exclude<StatAxisId, "y2"> | null {
  const inX = px >= rect.x && px <= rect.x + rect.w;
  const inY = py >= rect.y && py <= rect.y + rect.h;
  if (inY && px >= 0 && px < rect.x) return "y";
  if (inX && py > rect.y + rect.h && py <= height && px <= width) return "x";
  return null;
}
