// Position (and, for an inset, raise) one spatial panel's host element. The
// initial layout and every ResizeObserver tick go through here so they agree.
//
// An INSET panel (`SpatialPanel.inset`, an Origin layer drawn inside another
// layer's frame) is painted above its parent: a stacking level over the plain
// panels and an opaque background, so the parent's curves and ticks do not
// show through. The DOM order stays the panel order (`useSpatialPanelWindows`
// maps a clicked element back to its panel by that order).

import type { PlotBg } from "../../lib/plotview";
import { resolvePlotBg } from "../../lib/uplotOpts";
import type { PixelRect } from "../../lib/panelLayout";

export function placeSpatialPanel(
  div: HTMLElement,
  rect: PixelRect,
  inset: boolean,
  bg?: PlotBg,
): void {
  div.style.position = "absolute";
  div.style.left = `${rect.left}px`;
  div.style.top = `${rect.top}px`;
  div.style.width = `${rect.width}px`;
  div.style.height = `${rect.height}px`;
  if (!inset) return;
  div.style.zIndex = "2";
  div.style.background = resolvePlotBg(bg).axesBg;
}
