// Boxes an auto legend must not sit on: the results table and any other graph layer, and every note the plot
// draws (a fit label included). Text over text is a defect, so a spot a box overlaps costs `OBSTACLE`, which
// outweighs any number of data points; among spots that are clear, the legend still takes the one with the
// fewest points (lib/legendAutoPlace). Pure: boxes and counts in, counts out. All boxes are CSS px inside the frame.

import type { Center } from "./legendCenterPlace";

export interface Box { x0: number; y0: number; x1: number; y1: number }

/** The cost of a spot an obstacle overlaps: more than any plot has points (`BUDGET` in lib/legendAutoPlace is 6000). */
export const OBSTACLE = 1_000_000;

const overlaps = (a: Box, b: Box): boolean => a.x0 < b.x1 && a.x1 > b.x0 && a.y0 < b.y1 && a.y1 > b.y0;

/** The legend's candidate boxes in a `W`×`H` frame for a `w`×`h` legend: the four corners and the four edge spots (top and bottom centre, middle right and left). */
export function legendSpots(W: number, H: number, w: number, h: number): Record<"ne" | "nw" | "se" | "sw" | Center, Box> {
  const lo = (W - w) / 2;
  return {
    ne: { x0: W - w, y0: 0, x1: W, y1: h },
    nw: { x0: 0, y0: 0, x1: w, y1: h },
    se: { x0: W - w, y0: H - h, x1: W, y1: H },
    sw: { x0: 0, y0: H - h, x1: w, y1: H },
    nc: { x0: lo, y0: 0, x1: lo + w, y1: h },
    sc: { x0: lo, y0: H - h, x1: lo + w, y1: H },
    er: { x0: W - w, y0: (H - h) / 2, x1: W, y1: (H + h) / 2 },
    el: { x0: 0, y0: (H - h) / 2, x1: w, y1: (H + h) / 2 },
  };
}

/** `counts` with `OBSTACLE` added to every spot (of the same `W`×`H`, `w`×`h` legend) that overlaps one of `boxes`. */
export function withObstacles<K extends string>(counts: Record<K, number>, boxes: readonly Box[], W: number, H: number, w: number, h: number): Record<K, number> {
  if (boxes.length === 0) return counts;
  const spots = legendSpots(W, H, w, h) as Record<string, Box>;
  const out = { ...counts };
  for (const k of Object.keys(counts) as K[]) {
    const s = spots[k];
    if (s && boxes.some((b) => overlaps(s, b))) out[k] = counts[k] + OBSTACLE;
  }
  return out;
}

/** The boxes of the stage's graph layers (tables, images, insets) and notes, in frame px. `over` is the plot's frame element. */
export function frameObstacles(stage: HTMLElement, over: HTMLElement, notes: readonly Box[]): Box[] {
  const f = over.getBoundingClientRect();
  const out: Box[] = [...notes];
  stage.querySelectorAll<HTMLElement>("[data-layer-kind]").forEach((el) => {
    const r = el.getBoundingClientRect();
    if (r.width > 0 && r.height > 0) out.push({ x0: r.left - f.left, y0: r.top - f.top, x1: r.right - f.left, y1: r.bottom - f.top });
  });
  return out;
}
