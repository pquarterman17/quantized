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

import { framedRects, type Outsets } from "../../lib/framedLayout";
import { labelOutsets } from "../../lib/framedLabelOutsets";
import { withAboveLegends } from "../../lib/legendAboveRoom";
import { pageCutPx, suppressedXIndices } from "../../lib/panelLayout";
import { rectsOverlap } from "../../lib/panelOverlap";
import { stackingOrder } from "../../lib/panelPlace";
import type { PanelFit } from "../../lib/panelFit";
import type { SpatialPanel } from "../../lib/multipanel";
import type { PlotBg } from "../../lib/plotview";
import type { AxisFormat } from "../../lib/types";
import { DROP_TICKS, DROP_TITLE, framedBandPlan, panelBandInfo, scaledOuts, type BandFrame, type BandPlan } from "../../lib/panelBandScale";
import { resolvePlotBg } from "../../lib/uplotOpts";
import type { PixelRect } from "../../lib/panelLayout";
import { placeSpatialPanel } from "./spatialPanelDiv";
import { plotRatio } from "../../lib/plotRatio";
import { titledRects } from "./spatialPanelTitles";

export type { Outsets };

/** The bands a statistics panel (no uPlot: the Stat stage draws its own axes in the cell) keeps around its frame, in CSS px:
 *  the canvas's own margins (`statRender` MARGIN, and a category axis's bottom band). */
export const STAT_OUTSETS: Outsets = { l: 60, t: 20, r: 20, b: 64 };
/** A statistics panel's margins hold text with no slack: at the page's band scale `s` they are `s ** STAT_BAND_K` times as wide (the plan's frame says the same). */
export const STAT_BAND_K = 1;
/** The stat panel as the plan's rule sees it: its margins as one band (no tick share, no title length), shrinking at `STAT_BAND_K`. A
 *  plan that drops its title (`DROP_TITLE`) leaves no room for the axis numbers and title at all: the canvas draws none (`plotRect`). */
export const STAT_FRAME: BandFrame = { inset: false, out: { ...STAT_OUTSETS }, xTick: 0, yTick: 0, xTitleLen: 0, yTitleLen: 0, xTitlePx: 14, yTitlePx: 14, xLines: 1, yLines: 1, bandK: STAT_BAND_K };

/** The stat panel `i`'s bands under `plan` (the top padding does not scale, as for a plot): what `plotRect` draws and the layout reserves. */
export function statOutsets(plan: BandPlan | null, i: number): Outsets {
  if (!plan) return STAT_OUTSETS;
  const [o] = scaledOuts([STAT_FRAME], plan.scale, [plan.xDrop[i] ?? 0], [plan.yDrop[i] ?? 0], STAT_BAND_K);
  return { ...o, l: (plan.yDrop[i] ?? 0) & DROP_TITLE ? 1 : o.l, b: (plan.xDrop[i] ?? 0) & DROP_TITLE ? 1 : o.b }; // 1 px: the frame's own line
}

/** The axis bands around a panel's plot area, in CSS px. */
export function plotOutsets(u: uPlot): Outsets {
  const bb = u.bbox;
  if (!bb) return { l: 0, t: 0, r: 0, b: 0 };
  const pr = plotRatio(u);
  const band = (v: number) => Math.max(0, Math.round(v) || 0);
  return {
    l: band(bb.left / pr),
    t: band(bb.top / pr),
    r: band(u.width - (bb.left + bb.width) / pr),
    b: band(u.height - (bb.top + bb.height) / pr),
  };
}

/** The bands that hold something DRAWN, for a caption over the panel below. An x axis whose numbers are left to that panel (`BandPlan.lost`,
 *  a shared axis) keeps its band but draws only its tick marks in it, and one whose title Origin leaves blank keeps an empty title band. */
export function textOutsets(u: uPlot, p: Pick<SpatialPanel, "xAxisLabel">): Outsets {
  const o = plotOutsets(u);
  const a = u.axes?.[0] as (uPlot.Axis & { _values?: unknown; _size?: number }) | undefined;
  if (!a || a.label) return o; // an uPlot title fills its band
  const marks = Math.max(a.ticks?.size ?? 10, a.gap ?? 0); // Origin's own ticks are painted in the gap
  const blank = Array.isArray(a._values) && a._values.every((v) => v == null || !String(v).trim());
  if (blank) return { ...o, b: Math.min(o.b, marks) };
  return p.xAxisLabel === null && a._size ? { ...o, b: Math.min(o.b, a._size) } : o; // any other title the app draws itself, in its band
}

/** A plot whose size changed may pick other numbers, and with them another band (a number at the top edge needs a margin): on a page with panel
 *  titles, which stand right on the frames, lay the page out again when that happened. uPlot settles in a microtask queued by its `setSize`,
 *  so this one runs after it. At most twice. */
export function placeAgain(panels: readonly SpatialPanel[], plots: () => readonly (uPlot | undefined)[], turn: number, redo: () => void): void {
  if (turn >= 2 || !panels.some((p) => p.title)) return;
  const now = plots();
  const key = (): string => JSON.stringify(now.map((u) => u && plotOutsets(u)));
  const was = key();
  queueMicrotask(() => {
    if (plots().every((u, i) => u === now[i]) && key() !== was) redo();
  });
}

/** Lay the panels' PLOT AREAS on the decoded frame rects inside a `w` x `h` host
 *  (`spatialPixelRects`). Returns false, touching nothing, when the frames are
 *  untrusted (null rects); else every panel's plot area in host pixels. */
export function placeFramedPanels(
  w: number,
  h: number,
  panels: readonly SpatialPanel[],
  fit: PanelFit,
  pageSetup: { width: number; height: number } | null | undefined,
  divs: readonly (HTMLElement | undefined)[],
  plots: readonly (uPlot | undefined)[],
  bg?: PlotBg,
  plan: BandPlan | null = null,
  /** The app's tick size, px: a page whose panels have titles makes room for them (`lib/panelTitles`). */
  textPx = 16,
): PixelRect[] | null {
  const inset = panels.map((p) => !!p.inset);
  const out = plots.map((u, i) => (u ? plotOutsets(u) : panels[i]?.stat ? statOutsets(plan, i) : { l: 0, t: 0, r: 0, b: 0 }));
  const own = withAboveLegends(out, divs); // the layout's bands: the panels' own plus a legend above the frame
  let placed = framedRects(w, h, panels, fit, pageSetup, own);
  if (!placed) return null;
  // a page label hanging outside its plot area needs a margin of the host, or the host's edge hides it (two passes: the
  // frames shrink a little when the margin is taken, and a label's distance is a share of its frame)
  for (let pass = 0; pass < 2; pass++) {
    const { rects: r0, ml: l0, mt: t0 } = placed;
    const room = labelOutsets(panels, r0.map((r) => ({ left: r.left + l0, top: r.top + t0, width: r.width, height: r.height })), own);
    const grown = room === own ? null : framedRects(w, h, panels, fit, pageSetup, room);
    if (!grown) break;
    placed = grown;
  }
  const { ml, mt, page } = placed;
  const rects = titledRects(panels, placed, plots.map((u, i) => (u ? textOutsets(u, panels[i]) : out[i])), w, textPx, plan?.scale ?? 1, divs);
  // a layer that stands partly over an earlier one (an Origin inset hanging past its parent's frame) is painted above it
  // on the same opaque face as a contained inset; frames that only touch are not (the export's `rect_overlaps`)
  const over = rects.map((r, i) => inset[i] || rects.some((q, j) => {
    if (j >= i || panels[j].inset?.parent === i) return false; // later layers paint above; a panel's own inset never covers it
    return rectsOverlap(r, q);
  }));
  // a page the user arranged paints its frames in the export's order (back to front); an untouched page keeps its own
  const rank = panels.some((p) => p.placed) ? stackingOrder(panels) : null;
  rects.forEach((rect, i) => {
    const div = divs[i];
    const u = plots[i];
    if (!div || (!u && !panels[i].stat)) return;
    const o = out[i];
    const outer = {
      left: rect.left + ml - o.l,
      top: rect.top + mt - o.t,
      width: rect.width + o.l + o.r,
      height: rect.height + o.t + o.b,
    };
    placeSpatialPanel(div, outer, over[i], bg);
    // a panel standing past the page edge is cut there, axis bands and all (lib/panelLayout)
    const cut = page ? pageCutPx(outer, { left: page.left + ml, top: page.top + mt, width: page.width, height: page.height }) : null;
    div.style.clipPath = cut && (cut.r > 0 || cut.b > 0) ? `inset(-9999px ${cut.r}px ${cut.b}px -9999px)` : ""; // only right and bottom cut: a legend stands above
    if (rank) div.style.zIndex = String(rank[i]);
    if (over[i]) {
      // An inset hides its parent only behind its OWN plot area: its axis bands are transparent, or the opaque
      // face would also wipe the parent's tick labels and axis line that run past the inset's frame.
      const face = resolvePlotBg(bg).axesBg;
      div.style.background = `linear-gradient(${face}, ${face}) ${o.l}px ${o.t}px / ${rect.width}px ${rect.height}px no-repeat`;
    }
    u?.setSize({ width: outer.width, height: outer.height });
  });
  // each plot area in HOST pixels: where the page text layer anchors a label to its panel (lib/pageLabels)
  return rects.map((r) => ({ left: r.left + ml, top: r.top + mt, width: r.width, height: r.height }));
}

/** The band plan (`lib/panelBandScale.ts`) for a `w` x `h` host, from the panels' bands measured at scale 1
 *  (`base`) and their built options' tick shares and title lengths; null when every gap holds its bands. The plan
 *  asks, at each scale, whether the frames fit in the layout AT THAT scale (`framedRects` with the scaled bands,
 *  the formula `placeFramedPanels` places by). A panel in `blankX` has its x axis blanked (a shared axis), so its
 *  reserved band holds no text and asks for no room. */
export function framedBandPlanFor(
  w: number,
  h: number,
  panels: readonly SpatialPanel[],
  fit: PanelFit,
  pageSetup: { width: number; height: number } | null | undefined,
  base: readonly Outsets[],
  info: readonly ReturnType<typeof panelBandInfo>[],
  blankX: ReadonlySet<number> = new Set(),
  textPx = 16,
): BandPlan | null {
  const planFor = (blank: ReadonlySet<number>) => framedBandPlan(
    panels.map((p, i) => {
      const off = blank.has(i) && !p.stat;
      return { inset: !!p.inset, out: { ...base[i], b: off ? 0 : base[i].b }, ...info[i], ...(off ? { xTitleLen: 0 } : {}) };
    }),
    (out, s) => {
      const at = framedRects(w, h, panels, fit, pageSetup, out);
      return at && titledRects(panels, at, out, w, textPx, s);
    },
  );
  // The panels that would share the X axis of the one below if the gap between them were not counted. Where the plan
  // cannot keep such a panel's numbers, they are left to the panel below and the rest of the page is planned without
  // them: shrinking every text would not have saved them.
  const optional = suppressedXIndices(panels.map((p) => ({ ...p, pageRect: undefined, fmt: undefined })));
  const lost = new Set<number>();
  let plan = planFor(blankX);
  for (;;) {
    const more = [...optional].filter((i) => !blankX.has(i) && !lost.has(i) && !panels[i].stat && (plan?.xDrop[i] ?? 0) & DROP_TICKS);
    if (!more.length) break;
    more.forEach((i) => lost.add(i));
    plan = planFor(new Set([...blankX, ...lost]));
  }
  if (!lost.size) return plan;
  const whole = () => panels.map(() => null);
  const rest = plan ?? { scale: 1, xDrop: panels.map(() => 0), yDrop: panels.map(() => 0), xChars: whole(), yChars: whole() };
  return { ...rest, lost: [...lost].sort((a, b) => a - b) };
}

/** The axis formats a spatial page's panels carry of their OWN (an Origin layer's "Divide by"), as the lazy
 *  plot-part check needs them: with only the window's shared formats, a page whose every extra lives on a panel
 *  never loaded the axis-extras chunk, and drew its ticks undivided while the export divided them. */
export function spatialPanelFmts(panels: readonly SpatialPanel[]): AxisFormat[] {
  return panels.flatMap((p) => [p.fmt?.x, p.fmt?.y, p.fmt?.y2].filter((f): f is Partial<AxisFormat> => !!f)) as AxisFormat[];
}
