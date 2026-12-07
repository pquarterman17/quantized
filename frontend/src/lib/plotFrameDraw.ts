// A frame on screen (`SpatialPanel.frame` of a panel of an imported page, a cell of a panel window; `PlotView.plotFrame` of a single plot): an
// outline round uPlot's plot area, centred on its edge as a matplotlib spine is. The export draws the same box in points
// (`calc/figure_page_polish.draw_panel_frame`, for a single plot the override `frame`).

import type uPlot from "uplot";

import { framePx, type PanelFrame } from "./panelFrame";

export const frameReadyHook = (frame: PanelFrame) => (u: uPlot): void => {
  const w = framePx(frame);
  Object.assign(u.over.style, { outline: `${w}px solid ${frame.color ?? "var(--text)"}`, outlineOffset: `${-w / 2}px` });
};
