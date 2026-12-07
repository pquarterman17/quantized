// What a double-click inside one cell of an imported page landed on (docs/panels_own_contract.md, section 4): an axis band (the panel's
// Axis popup), a curve (that curve's popup, by its own channel), or neither (the row-window popup, as before). The legend is found by
// the caller from the DOM. Lazy: it runs after a double-click.

import type uPlot from "uplot";

import { spatialPlottedChannels, type SpatialPanel } from "../../lib/multipanel";
import type { AxisId, AxisTab } from "../../store/figureDialogs";
import { CURVE_PICK_PX, nearestCurve } from "./plotPick";

type Box = Pick<DOMRect, "left" | "right" | "top" | "bottom">;
/** `tab`: the axis popup's section a number tick label opens (its Tick labels tab). */
export type PanelHit = { axis: AxisId; tab?: AxisTab } | { channel: number } | null;

export async function spatialPanelHit(u: uPlot | undefined, panel: SpatialPanel, over: Box, root: Box, x: number, y: number, rootEl?: Element): Promise<PanelHit> {
  const { axisAtPoint, onTickLabels } = await import("./axisAtPoint");
  const axis = axisAtPoint(over, root, x, y, false);
  if (axis) return { axis, ...(rootEl && onTickLabels(rootEl, x, y) ? { tab: "labels" as const } : {}) };
  if (!u || x < over.left || x > over.right || y < over.top || y > over.bottom) return null;
  const plotted = spatialPlottedChannels(panel);
  const i = nearestCurve(u, [x - over.left, y - over.top], plotted.length, CURVE_PICK_PX);
  return i != null && plotted[i] !== undefined ? { channel: plotted[i] } : null;
}
