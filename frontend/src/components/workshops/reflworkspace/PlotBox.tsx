// Reflectometry workspace: the box one plot is drawn in. The pane gives it its height (a flex share with a floor from the
// CSS: `min-height`), and the plot is drawn to the box it ended up with, never the other way round. `contain: size` and
// `overflow: hidden` keep the plot from asking its box for more room, so a resize cannot feed back into itself. Where the
// panes are too short for every floor, the pane scrolls instead of squeezing a plot until its ticks collide.

import type { ReactNode } from "react";

import { usePaneBox } from "./usePaneBox";

export default function PlotBox({ testId, share, kind, fallback, children }: { testId: string; share: number; kind: "r" | "residual" | "sld" | "angle"; fallback: number; children: (height: number) => ReactNode }) {
  const [ref, box] = usePaneBox({ width: 400, height: fallback });
  return (
    <div ref={ref} className={`qzk-wsp-plot qzk-wsp-plot-${kind}`} data-testid={testId} style={{ flexGrow: share }}>
      {children(box.height)}
    </div>
  );
}
