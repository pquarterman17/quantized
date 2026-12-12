// Which axis a point on a statistics canvas is on, for a double-click that opens the Axis popup: the band left of the
// plot rectangle (tick labels and the rotated title) is the vertical axis, the band under it (tick or group labels
// and the title) the horizontal one. Inside the plot, and in a corner, is neither. Pure; the rectangle is the one the
// painter used (`statRender.plotRect`), so the click and the picture cannot disagree. A box / violin plot with a right-hand value
// axis (F-986) has a third band: the room right of the plot (its tick numbers and its turned title) is the "y2" axis.

import type { StatAxisId } from "../../lib/statAxisFields";

interface Box {
  x: number;
  y: number;
  w: number;
  h: number;
}

/** "y", "x" or (`hasRight`) "y2" for a point (px, py) on a `width` x `height` canvas whose plot rectangle is `rect`; null otherwise. */
export function axisAtPoint(rect: Box, width: number, height: number, px: number, py: number, hasRight = false): StatAxisId | null {
  const inX = px >= rect.x && px <= rect.x + rect.w;
  const inY = py >= rect.y && py <= rect.y + rect.h;
  if (inY && px >= 0 && px < rect.x) return "y";
  if (hasRight && inY && px > rect.x + rect.w && px <= width) return "y2";
  if (inX && py > rect.y + rect.h && py <= height && px <= width) return "x";
  return null;
}
