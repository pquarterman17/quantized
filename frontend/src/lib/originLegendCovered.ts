// A layer's legend whose decoded place lies OUTSIDE its frame cannot be put where Origin has it; the corner fallback is the
// frame's upper right, which is exactly where an inset hanging past the frame stands (Figure4 Graph9: the legend sits above
// the frame, the second layer covers the corner). That legend is left out, never drawn behind the layer above it.
import type { OriginFigure } from "./originFigureTypes";
import { originLegendFrameXY } from "./originLegendState";
import { straddlingLayers } from "./panelOverlap";
import type { NormalizedFrameRect } from "./originPanels";

type Placed = { pageRect?: NormalizedFrameRect; sourceFigureIds?: string[] };

/** Indices of panels whose legend has a decoded place outside the frame and whose frame is partly covered by (or covers) another. */
export function coveredLegendPanels(panels: readonly Placed[], figures: ReadonlyMap<string, OriginFigure>): Set<number> {
  const pair = straddlingLayers(panels);
  const out = new Set<number>();
  if (!pair) return out;
  for (const i of pair) {
    const fig = panels[i].sourceFigureIds?.[0] ? figures.get(panels[i].sourceFigureIds![0]) : undefined;
    if (fig?.legend_pos && !originLegendFrameXY(fig)) out.add(i);
  }
  return out;
}
