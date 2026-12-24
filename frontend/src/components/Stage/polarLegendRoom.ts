// The polar plot's legend and its circle make room for each other. Lazy, with the polar stage.
//
// The legend is a DOM box beside the canvas (`PlotLegend`), placed by the stage's frame variables (`--qz-frame-*`, what the X-Y plot's
// uPlot publishes): here the frame is the SQUARE the circle fills, which is what the export's polar axes box is, so a corner, a frame
// fraction and "outside right" mean the same place in both pictures. An "auto" legend is the `.out` column right of the frame; the
// circle gives it the room it measures.

import { FRAME_VARS } from "../../lib/uplotFrameVars";
import { observeResize } from "../../lib/ownDocument";

/** The `.qzk-stage` (or background stage) the canvas host sits in. */
const stageOf = (host: HTMLElement): HTMLElement | null => host.parentElement;

/** Pixels the circle gives up on the right for an `.out` legend: its width and the gap, never more than 40 % of the canvas. */
export function legendRoom(host: HTMLElement, width: number): number {
  const out = stageOf(host)?.querySelector<HTMLElement>(":scope > .qzk-legend.out");
  return out && out.offsetWidth > 0 ? Math.min(out.offsetWidth + 16, width * 0.4) : 0; // not laid out (0 wide): no room
}

/** Pixels the circle gives up at its top for a legend above its frame (an imported place): its height, never more than 30 % of the
 *  canvas. 0 when there is none, or it is not laid out. */
export function aboveRoom(host: HTMLElement): number {
  const above = stageOf(host)?.querySelector<HTMLElement>(':scope > .qzk-legend[style*="--lg-a"]');
  return above && above.offsetHeight > 0 ? Math.min(above.offsetHeight + 4, host.clientHeight * 0.3) : 0;
}

/** Publish the circle's frame (relative to the stage) for the legend's `calc()` placement. */
export function publishFrame(host: HTMLElement, cx: number, cy: number, radius: number, lift = 0): void {
  const stage = stageOf(host);
  if (!stage) return;
  const set = (name: string, px: number) => stage.style.setProperty(name, `${Math.round(px * 100) / 100}px`);
  set(FRAME_VARS.left, host.offsetLeft + cx - radius);
  set(FRAME_VARS.top, host.offsetTop + cy - radius);
  set(FRAME_VARS.width, 2 * radius);
  set(FRAME_VARS.height, 2 * radius);
  set("--qz-lg-lift", lift); // a legend above the frame stands over the 90-degree label, not on it
}

/** Repaint when the room the legend takes changes: it appears, goes, is moved beside or off the circle, or changes size (a rename,
 *  a look, a font). Returns the cleanup. */
export function watchLegend(host: HTMLElement, width: () => number, repaint: () => void): () => void {
  const stage = stageOf(host);
  if (!stage) return () => undefined;
  const taken = () => `${legendRoom(host, width())} ${aboveRoom(host)}`;
  let last = taken();
  const check = () => {
    const now = taken();
    if (now !== last) { last = now; repaint(); }
  };
  let ro: (() => void) | null = null;
  const attach = () => {
    ro?.();
    const box = stage.querySelector<HTMLElement>(":scope > .qzk-legend");
    ro = box ? observeResize(box, check) : null;
  };
  const mo = new MutationObserver(() => { attach(); check(); });
  mo.observe(stage, { childList: true, subtree: true, attributes: true, attributeFilter: ["class", "style"] });
  attach();
  return () => { mo.disconnect(); ro?.(); };
}
