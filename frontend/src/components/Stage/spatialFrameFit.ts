// A decoded layer FRAME is Origin's plot-area box (the axes rectangle); the
// tick labels and axis titles sit OUTSIDE it, in the page's whitespace. uPlot
// sizes its canvas as the OUTER box (axes included), so handing it a frame
// rect makes the axis bands eat the frame: a histogram strip whose frame is
// ~26 % of its scatter's height (SOP_meas Graph4, 236 vs 898 page units)
// drew an ~8 px plot with a big empty gap under each scatter.
//
// `placeFramedPanels` places each panel so its plot area (`u.over`) coincides
// with its frame rect: the host is shrunk by the outermost panels' axis
// bands, the frames are laid out in what is left (the same
// `spatialPixelRects` the screen always used), and every panel's div is grown
// outward by its own measured bands. The bands are uPlot's own (`u.bbox`),
// which do not depend on the canvas size, so one pass settles.

import uPlot from "uplot";

import { spatialPixelRects, type PixelRect } from "../../lib/panelLayout";
import type { PanelFit } from "../../lib/panelFit";
import type { SpatialPanel } from "../../lib/multipanel";
import type { PlotBg } from "../../lib/plotview";
import type { AxisFormat } from "../../lib/types";
import { framedBandPlan, panelBandInfo, type BandPlan } from "../../lib/panelBandScale";
import { resolvePlotBg } from "../../lib/uplotOpts";
import { placeSpatialPanel } from "./spatialPanelDiv";

export interface Outsets {
  l: number;
  t: number;
  r: number;
  b: number;
}

/** The axis bands around a panel's plot area, in CSS px. */
export function plotOutsets(u: uPlot): Outsets {
  const bb = u.bbox;
  if (!bb) return { l: 0, t: 0, r: 0, b: 0 };
  const pr = uPlot.pxRatio || 1;
  const band = (v: number) => Math.max(0, Math.round(v) || 0);
  return {
    l: band(bb.left / pr),
    t: band(bb.top / pr),
    r: band(u.width - (bb.left + bb.width) / pr),
    b: band(u.height - (bb.top + bb.height) / pr),
  };
}

/** The frame rects inside a `w` x `h` host once `out` (each panel's axis bands) is reserved around the outermost
 *  frames, and the host's offset `{ml, mt}`; null when the frames are untrusted. Shared by the placement and by the
 *  band plan, so both see the same frames. */
export function framedRects(
  w: number,
  h: number,
  panels: readonly SpatialPanel[],
  fit: PanelFit,
  pageSetup: { width: number; height: number } | null | undefined,
  out: readonly Outsets[],
): { rects: PixelRect[]; ml: number; mt: number } | null {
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
  return { rects: rectsFor(Math.max(1, w - ml - mr), Math.max(1, h - mt - mb)) ?? base, ml, mt };
}

/** Lay the panels' PLOT AREAS on the decoded frame rects inside a `w` x `h` host
 *  (`spatialPixelRects`). Returns false, touching nothing, when the frames are
 *  untrusted (null rects). */
export function placeFramedPanels(
  w: number,
  h: number,
  panels: readonly SpatialPanel[],
  fit: PanelFit,
  pageSetup: { width: number; height: number } | null | undefined,
  divs: readonly (HTMLElement | undefined)[],
  plots: readonly (uPlot | undefined)[],
  bg?: PlotBg,
): boolean {
  const inset = panels.map((p) => !!p.inset);
  const out = plots.map((u) => (u ? plotOutsets(u) : { l: 0, t: 0, r: 0, b: 0 }));
  const placed = framedRects(w, h, panels, fit, pageSetup, out);
  if (!placed) return false;
  const { rects, ml, mt } = placed;
  rects.forEach((rect, i) => {
    const div = divs[i];
    const u = plots[i];
    if (!div || !u) return;
    const o = out[i];
    const outer = {
      left: rect.left + ml - o.l,
      top: rect.top + mt - o.t,
      width: rect.width + o.l + o.r,
      height: rect.height + o.t + o.b,
    };
    placeSpatialPanel(div, outer, !!inset[i], bg);
    if (inset[i]) {
      // An inset hides its parent only behind its OWN plot area: its axis bands are transparent, or the opaque
      // face would also wipe the parent's tick labels and axis line that run past the inset's frame.
      const face = resolvePlotBg(bg).axesBg;
      div.style.background = `linear-gradient(${face}, ${face}) ${o.l}px ${o.t}px / ${rect.width}px ${rect.height}px no-repeat`;
    }
    u.setSize({ width: outer.width, height: outer.height });
  });
  return true;
}

/** The band plan (`lib/panelBandScale.ts`) for a `w` x `h` host, from the panels' bands measured at scale 1
 *  (`base`) and their built options' tick shares and title lengths; null when every gap holds its bands. A panel in
 *  `blankX` has its x axis blanked (a shared axis), so its reserved band holds no text and asks for no room. */
export function framedBandPlanFor(
  w: number,
  h: number,
  panels: readonly SpatialPanel[],
  fit: PanelFit,
  pageSetup: { width: number; height: number } | null | undefined,
  base: readonly Outsets[],
  info: readonly ReturnType<typeof panelBandInfo>[],
  blankX: ReadonlySet<number> = new Set(),
): BandPlan | null {
  const placed = framedRects(w, h, panels, fit, pageSetup, base);
  if (!placed) return null;
  return framedBandPlan(placed.rects.map((rect, i) => ({ rect, inset: !!panels[i].inset, out: { ...base[i], b: blankX.has(i) ? 0 : base[i].b }, ...info[i] })));
}

/** The axis formats a spatial page's panels carry of their OWN (an Origin layer's "Divide by"), as the lazy
 *  plot-part check needs them: with only the window's shared formats, a page whose every extra lives on a panel
 *  never loaded the axis-extras chunk, and drew its ticks undivided while the export divided them. */
export function spatialPanelFmts(panels: readonly SpatialPanel[]): AxisFormat[] {
  return panels.flatMap((p) => [p.fmt?.x, p.fmt?.y, p.fmt?.y2].filter((f): f is Partial<AxisFormat> => !!f)) as AxisFormat[];
}
