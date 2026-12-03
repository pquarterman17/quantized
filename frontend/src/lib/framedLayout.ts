// Where a spatial page's FRAMES go in a host once the axis bands around them are reserved. A decoded frame is the
// plot area; the bands sit outside it, so the host is shrunk by the outermost panels' bands and the frames are laid
// in what is left (the same `spatialPixelRects` the screen always used). One formula, three readers: the screen's
// placement (`components/Stage/spatialFrameFit.ts`), the band plan's search over scales
// (`lib/panelBandScale.ts`, which must ask "does it fit in the layout AT THAT scale"), and the tests.
import type { SpatialPanel } from "./multipanel";
import type { PanelFit } from "./panelFit";
import { pagePixelBox, pageValidRects, spatialPixelRects, type PixelRect } from "./panelLayout";

export interface Outsets {
  l: number;
  t: number;
  r: number;
  b: number;
}

/** The frame rects inside a `w` x `h` host once `out` (each panel's axis bands) is reserved around the outermost
 *  tiled frames, and the host's offset `{ml, mt}`; null when the frames are untrusted. An inset sits inside its
 *  parent and reserves nothing. `page` is the page's own box in the same host pixels (offset `{ml, mt}` still to add)
 *  when the "page" fit is in force and every panel has its page position, else null: the stage cuts a panel at it. */
export function framedRects(
  w: number,
  h: number,
  panels: readonly Pick<SpatialPanel, "frameRect" | "layoutAspect" | "pageRect" | "pageAspect" | "inset">[],
  fit: PanelFit,
  pageSetup: { width: number; height: number } | null | undefined,
  out: readonly Outsets[],
): { rects: PixelRect[]; ml: number; mt: number; page: PixelRect | null } | null {
  const rectsFor = (fw: number, fh: number) => spatialPixelRects(panels, fw, fh, fit, pageSetup);
  const inset = panels.map((p) => !!p.inset);
  const base = rectsFor(w, h);
  if (!base) return null;
  const tiled = base.map((_, i) => i).filter((i) => !inset[i]);
  const edge = (pick: (r: PixelRect) => number, best: number, side: keyof Outsets): number =>
    Math.max(0, ...tiled.filter((i) => Math.abs(pick(base[i]) - best) <= 1).map((i) => out[i]?.[side] ?? 0));
  const minL = Math.min(...tiled.map((i) => base[i].left));
  const minT = Math.min(...tiled.map((i) => base[i].top));
  const maxR = Math.max(...tiled.map((i) => base[i].left + base[i].width));
  const maxB = Math.max(...tiled.map((i) => base[i].top + base[i].height));
  const ml = edge((r) => r.left, minL, "l");
  const mt = edge((r) => r.top, minT, "t");
  const mr = edge((r) => r.left + r.width, maxR, "r");
  const mb = edge((r) => r.top + r.height, maxB, "b");
  const fw = Math.max(1, w - ml - mr);
  const fh = Math.max(1, h - mt - mb);
  const rects = rectsFor(fw, fh) ?? base;
  const onPage = fit === "page" && pageValidRects(panels) !== null;
  return { rects, ml, mt, page: onPage ? pagePixelBox(panels, fw, fh, pageSetup) : null };
}
