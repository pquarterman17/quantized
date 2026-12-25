// What a mini-bar has to stay clear of, read from the live plot: the selected
// curve as it is drawn (or the axis' own side), and the controls over the plot.

import type uPlot from "uplot";

import { barBoxes } from "../../../lib/uplotBars";
import type { PlotSelection } from "../../../store/plotSelection";
import { haloGeometry, haloKey, isTurned, visibleRuns } from "../plotPick";
import type { Box, PlaceInput, Pt, Side } from "./miniBarPlace";

/** Where on the object the click that selected it landed, in its own data units, so it stays on the curve through a zoom. */
export interface ClickedAt { x: number; y: number }

const OVERLAYS = ".qzk-legend, .qzk-float-tools, .qzk-readout, .qzk-tool-hud, .qzk-zoom-chip, .qzk-result-chips, [data-testid='inset-box']";
/** An axis bar minds only this many curves: past that the plot is full anyway. */
const MAX_CURVES = 12;

export function clickedAt(u: uPlot, sel: PlotSelection, plotted: readonly number[], clientX: number, clientY: number): ClickedAt | null {
  if (sel.kind !== "series") return null;
  const o = u.over.getBoundingClientRect();
  const [left, top] = [clientX - o.left, clientY - o.top];
  if (left < 0 || top < 0 || left > o.width || top > o.height) return null; // a legend row
  const turned = isTurned(u);
  const scale = u.series[plotted.indexOf(sel.channel) + 1]?.scale ?? "y";
  return { x: u.posToVal(turned ? top : left, "x"), y: u.posToVal(turned ? left : top, scale) };
}

function overlays(stage: Element): Box[] {
  const s = stage.getBoundingClientRect();
  return [...stage.querySelectorAll(OVERLAYS)].flatMap((el) => {
    const r = el.getBoundingClientRect();
    return r.width > 0 && r.height > 0 ? [{ x: r.left - s.left, y: r.top - s.top, w: r.width, h: r.height }] : [];
  });
}

/** Everything a placement depends on, as a cheap string read once per frame. */
export function placeKey(u: uPlot, stage: Element, sel: PlotSelection, plotted: readonly number[], bar: { w: number; h: number }): string {
  const boxes = overlays(stage).map((b) => [b.x, b.y, b.w, b.h].map(Math.round).join(",")).join(";");
  return `${haloKey(u, stage, sel, plotted)}|${bar.w}x${bar.h}|${boxes}`;
}

export function placeInput(u: uPlot, stage: Element, sel: PlotSelection, plotted: readonly number[], bar: { w: number; h: number }, clicked: ClickedAt | null, prev: Pt | null): PlaceInput {
  const s = stage.getBoundingClientRect();
  const { clip: frame, box } = haloGeometry(u, stage, sel, plotted);
  const at = (i: number): Pt[][] => (i >= 0 && u.series[i + 1]?.show !== false ? visibleRuns(u, i).map((run) => run.map(([x, y]): Pt => [x + frame.x, y + frame.y])) : []);
  const base = { stage: { w: s.width, h: s.height }, frame, bar, avoid: overlays(stage), prev };
  if (sel.kind !== "series") {
    const side: Side = !box || box.y >= frame.y + frame.h - 1 ? "bottom" : box.x < frame.x ? "left" : "right";
    const anchor: Pt = side === "bottom" ? [frame.x + frame.w / 2, frame.y + frame.h] : [side === "left" ? frame.x : frame.x + frame.w, frame.y + frame.h / 2];
    return { ...base, side, anchor, runs: plotted.slice(0, MAX_CURVES).flatMap((_, i) => at(i)) };
  }
  const i = plotted.indexOf(sel.channel);
  const runs = at(i);
  let anchor: Pt | null = null;
  if (clicked) {
    const turned = isTurned(u);
    const a = u.valToPos(clicked.x, "x", false);
    const b = u.valToPos(clicked.y, u.series[i + 1]?.scale ?? "y", false);
    const [x, y] = turned ? [b, a] : [a, b];
    if (x >= 0 && y >= 0 && x <= frame.w && y <= frame.h) anchor = [x + frame.x, y + frame.y];
  }
  const points = runs.flat().filter(([x, y]) => x >= frame.x && x <= frame.x + frame.w && y >= frame.y && y <= frame.y + frame.h);
  anchor ??= points[points.length >> 1] ?? [frame.x + frame.w / 2, frame.y];
  const k = (u.bbox?.width ?? 0) / (frame.w || 1) || 1; // recorded in canvas pixels
  const ink = (barBoxes.get(u)?.get(i + 1) ?? []).map(([l, t, w, h]): Box => ({ x: (l - (u.bbox?.left ?? 0)) / k + frame.x, y: (t - (u.bbox?.top ?? 0)) / k + frame.y, w: w / k, h: h / k }));
  return { ...base, anchor, runs, ink };
}
