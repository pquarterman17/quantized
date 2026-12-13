// The mount point of the stage's page text layer inside the spatial host, and the hand-off of the panels' frames to it
// (F-368). The host's children are rebuilt imperatively on every layout build, so the layer is one more child of the host,
// created per build; `PageTextLayer` is portalled into it from React.
import type { Dispatch, SetStateAction } from "react";

import type { PixelRect } from "../../lib/panelLayout";
import type { BandPlan } from "../../lib/panelBandScale";
import { pageTextScale } from "../../lib/panelTextScale";
import type { PageTextTarget } from "./useMultiPanelStageTypes";

/** An empty layer over the whole host that lets every pointer through except on a label. */
export function newPageTextLayer(host: HTMLElement): HTMLDivElement {
  const layer = document.createElement("div");
  layer.className = "qzk-page-text-layer";
  layer.style.cssText = "position:absolute;inset:0;pointer-events:none;overflow:hidden;z-index:3";
  return host.appendChild(layer);
}

const same = (a: readonly PixelRect[], b: readonly PixelRect[]) =>
  a.length === b.length && a.every((r, i) => r.left === b[i].left && r.top === b[i].top && r.width === b[i].width && r.height === b[i].height);

/** Hand `frames` to the React side unless nothing moved (a resize tick that changed no frame is no render). */
export function publishPageFrames(
  set: Dispatch<SetStateAction<PageTextTarget | null>>,
  target: HTMLDivElement,
  frames: PixelRect[],
  plan: Pick<BandPlan, "scale"> | null = null,
): void {
  const scale = pageTextScale(plan);
  set((prev) => (prev && prev.target === target && prev.scale === scale && same(prev.frames, frames) ? prev : { target, frames, scale }));
}
