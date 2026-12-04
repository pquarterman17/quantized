// Which panel frame a click on the page belongs to, for a label added there (`PageTextLayer`): the frame that holds the point, else
// the one whose centre is nearest. Pure; frames are in host pixels as `placeFramedPanels` makes them.
import type { FrameRect } from "../../lib/panelLayout";

/** Index of the frame for `p`, or -1 when there is none with a size. */
export function nearestFrame(frames: readonly FrameRect[], p: { x: number; y: number }): number {
  let best = -1;
  let bestD = Infinity;
  frames.forEach((f, i) => {
    if (!(f.width > 0 && f.height > 0)) return;
    const inside = p.x >= f.left && p.x <= f.left + f.width && p.y >= f.top && p.y <= f.top + f.height;
    const d = inside ? -1 : Math.hypot(p.x - (f.left + f.width / 2), p.y - (f.top + f.height / 2));
    if (d < bestD) [best, bestD] = [i, d];
  });
  return best;
}
