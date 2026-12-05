// The page's background colour on screen (`PageSetup.background`, set in Page setup): a div behind the panels, over the page's own
// box in the "page" fit and over the whole stage otherwise. "Export page" paints the same colour behind its panels
// (`background` of the figure-page request). Nothing is added without a colour, so an untouched page is drawn as before.

import type uPlot from "uplot";

import type { SpatialPanel } from "../../lib/multipanel";
import { pagePixelBox } from "../../lib/panelLayout";
import type { PageSetup } from "../../lib/pagesetup";

/** A panel's plot area painted with the plot background, behind its curves: over the page colour, as "Export page" draws its axes. */
export const plotAreaFillHook = (color: string) => (u: uPlot): void => {
  u.ctx.save();
  u.ctx.fillStyle = color;
  u.ctx.fillRect(u.bbox.left, u.bbox.top, u.bbox.width, u.bbox.height);
  u.ctx.restore();
};

export function addPageBackdrop(
  host: HTMLElement,
  panels: readonly Pick<SpatialPanel, "pageAspect">[],
  pageSetup: PageSetup | null | undefined,
  inPageFit: boolean,
  width: number,
  height: number,
): void {
  if (!pageSetup?.background) return;
  const box = inPageFit ? pagePixelBox(panels, width, height, pageSetup) : null;
  const el = document.createElement("div");
  el.className = "qzk-page-backdrop";
  el.setAttribute("aria-hidden", "true");
  Object.assign(el.style, {
    position: "absolute",
    left: `${box?.left ?? 0}px`,
    top: `${box?.top ?? 0}px`,
    width: `${box?.width ?? width}px`,
    height: `${box?.height ?? height}px`,
    background: pageSetup.background,
    pointerEvents: "none",
  });
  host.appendChild(el);
}
