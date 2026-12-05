// The frame of one panel on screen (`SpatialPanel.frame`): an outline round uPlot's plot area, centred on its edge as a matplotlib
// spine is. "Export page" draws the same box in points (`calc/figure_page_polish.draw_panel_frame`).

import type uPlot from "uplot";

import { framePx, type PanelFrame } from "../../lib/panelFrame";

export const frameReadyHook = (frame: PanelFrame) => (u: uPlot): void => {
  const w = framePx(frame);
  Object.assign(u.over.style, { outline: `${w}px solid ${frame.color ?? "var(--text)"}`, outlineOffset: `${-w / 2}px` });
};
