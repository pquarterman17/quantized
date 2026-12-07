// Which layers of an Origin page stand PARTLY over another layer's frame (an inset that hangs past its parent). "Export
// page" draws them like any other layer, each at its own frame, later layers over earlier (`calc.figure_page`'s
// `rect_overlaps`, the same 2 % rule). A nested inset (fully inside its parent) and panels side by side (frames that only
// touch) are not such a pair.

import type { NormalizedFrameRect } from "./originPanels";

/** Overlap this large relative to the smaller frame is a real overlap, not touching edges. */
export const COVER_TOL_FRACTION = 0.02;
const EPS = 1e-9;

/** True when `a` and `b` overlap by more than 2 % of the smaller one. */
export function rectsOverlap(a: NormalizedFrameRect, b: NormalizedFrameRect): boolean {
  const across = Math.max(0, Math.min(a.left + a.width, b.left + b.width) - Math.max(a.left, b.left));
  const down = Math.max(0, Math.min(a.top + a.height, b.top + b.height) - Math.max(a.top, b.top));
  return across * down > COVER_TOL_FRACTION * Math.min(a.width * a.height, b.width * b.height);
}

function within(f: NormalizedFrameRect, g: NormalizedFrameRect): boolean {
  return f.left >= g.left - EPS && f.top >= g.top - EPS && f.left + f.width <= g.left + g.width + EPS && f.top + f.height <= g.top + g.height + EPS;
}

/** The first pair `[i, j]` (i < j) of layers where one stands partly over the other, or null. */
export function straddlingLayers(panels: readonly { pageRect?: NormalizedFrameRect }[]): [number, number] | null {
  for (let j = 0; j < panels.length; j++) {
    const b = panels[j].pageRect;
    if (!b) continue;
    for (let i = 0; i < j; i++) {
      const a = panels[i].pageRect;
      if (a && rectsOverlap(a, b) && !within(a, b) && !within(b, a)) return [i, j];
    }
  }
  return null;
}
