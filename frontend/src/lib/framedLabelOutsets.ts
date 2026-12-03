// Room for the Origin page labels that hang outside a panel's plot area (F-368). A label above and left of the top-left
// panel sits at a negative `u` and `v` of its frame, which is outside the host unless the layout leaves it a margin: the
// frames are placed inside the host after reserving the axis bands (`lib/framedLayout`), and the labels were hidden
// by the host's edge. This widens those reserved bands, for the LAYOUT only (the panel boxes are still grown by the
// bands uPlot really has), so that every label's corner lies inside the host. A label's text hangs right and down
// from its corner, so only the left and top edges need the corner's distance; the right and bottom edges keep a
// label's corner on the stage too.
import type { Outsets } from "./framedLayout";
import type { SpatialPanel } from "./multipanel";
import type { PixelRect } from "./panelLayout";

const PAD = 2; // px of host kept beyond the corner
const TEXT_PX = 14; // a label's own height: it must fit under a top margin and beside a side margin

/** `out` with each side raised to the room the panels' labels need around `frames` (the plot areas in host pixels, as
 *  `placeFramedPanels` places them). The same array when no label needs more. */
export function labelOutsets(
  panels: readonly Pick<SpatialPanel, "pageLabels" | "inset">[],
  frames: readonly PixelRect[],
  out: readonly Outsets[],
): Outsets[] {
  const next = out.map((o) => ({ ...o }));
  let changed = false;
  panels.forEach((p, i) => {
    const f = frames[i];
    if (!f || p.inset) return;
    for (const l of p.pageLabels ?? []) {
      const dx = -l.u * f.width; // how far left of the frame's left edge the corner is (negative: right of it)
      const dy = -l.v * f.height;
      const want: Outsets = {
        l: dx > 0 ? Math.ceil(dx + PAD) : 0,
        t: dy > 0 ? Math.ceil(dy + PAD) : 0,
        r: (l.u - 1) * f.width > 0 ? Math.ceil((l.u - 1) * f.width + TEXT_PX * 3) : 0,
        b: (l.v - 1) * f.height > 0 ? Math.ceil((l.v - 1) * f.height + TEXT_PX) : 0,
      };
      for (const side of ["l", "t", "r", "b"] as const) {
        if (want[side] > next[i][side]) {
          next[i][side] = want[side];
          changed = true;
        }
      }
    }
  });
  return changed ? next : (out as Outsets[]);
}
