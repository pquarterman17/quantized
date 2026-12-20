// The screen side of a results table beside the plot (lib/tableBeside.ts decides; this reads the live plot and applies it).
// One decision per stage, shared by every graph layer box of that stage: it writes `--qz-table-room` on the stage (the plot
// host gives up that many px on its right, shell.css / PlotViewport) and hands each beside table its box.
//
// Stable: the decision reads the DATA'S shape in the plot's full width, never the narrowed plot (the host's width plus the
// room already given up), so narrowing cannot change the answer and the plot cannot loop between narrow and wide. A zoomed or
// panned plot keeps the decision it had (the visible points then say nothing about where the data lies); a resize recomputes,
// in 16 px steps.

import type uPlot from "uplot";

import type { GraphLayer } from "../../lib/graphLayers";
import { besideLayout, type BesideLayout, type FitLabelObstacles } from "../../lib/tableBeside";
import { plotInk } from "../../lib/plotInk";
import type { TablePoints } from "../../lib/tableAutoFit";

/** The plot host's width the frame does not use: the Y axis, its title and the right padding. */
const GUTTER_PX = 90;
const STEP_PX = 16;
const ROOM_VAR = "--qz-table-room";

interface State { key: string; layout: BesideLayout | null; ids: string; layers: readonly GraphLayer[]; at: number }
/** A plot not asked about for this long is gone (a panel rebuilt: its old plot never says so). */
const STALE_MS = 1500;
interface Asked { ids: Set<string>; basis: string }
/** Per stage, per plot on it (a stack, an x-break row or a facet grid has one per panel; a single plot has one): the decision
 *  and what was asked of it. The stage gives up the widest room any of them asks (`ROOM_VAR`): its panels narrow together. */
const states = new WeakMap<HTMLElement, Map<uPlot, State>>();
/** Tables that must stand beside their plot because inside it they would cover the legend (Stage/tableLegendLive asks), and the plot's
 *  size and data they were asked at: a resize or other data asks again. */
const forced = new WeakMap<HTMLElement, Map<uPlot, Asked>>();
let relaxedShare = 0.4;

const plotsOf = <T,>(m: WeakMap<HTMLElement, Map<uPlot, T>>, stage: HTMLElement): Map<uPlot, T> => {
  let inner = m.get(stage);
  if (!inner) m.set(stage, (inner = new Map()));
  return inner;
};

/** Write (or clear) the stage's room: the widest any of its plots' decisions takes. */
function publish(stage: HTMLElement): void {
  const all = plotsOf(states, stage);
  const now = Date.now();
  for (const [u, s] of all) if (now - s.at > STALE_MS) all.delete(u);
  const room = Math.max(0, ...[...all.values()].map((s) => s.layout?.room ?? 0));
  if (room > 0) stage.style.setProperty(ROOM_VAR, `${room}px`);
  else stage.style.removeProperty(ROOM_VAR);
}

/** Ask for `id` of plot `u` beside it, the plot keeping only `share` of its width (lib/tableLegendRule BESIDE_RELAXED_SHARE). True when newly asked. */
export function forceBeside(stage: HTMLElement, u: uPlot, id: string, share: number): boolean {
  relaxedShare = share;
  const all = plotsOf(forced, stage);
  const f = all.get(u);
  if (f?.ids.has(id)) return false;
  const next = f ?? { ids: new Set<string>(), basis: "" };
  next.ids.add(id);
  all.set(u, next);
  plotsOf(states, stage).delete(u); // decided again, with this table beside
  return true;
}

/** Whether `id` was asked beside plot `u` (so a table still inside has nowhere to go). */
export const wasForced = (stage: HTMLElement, u: uPlot, id: string): boolean => plotsOf(forced, stage).get(u)?.ids.has(id) ?? false;

/** Whether the plot shows its whole data (an autoscaled range, within the axes' 5 % padding on each side). */
export function fullView(u: uPlot): boolean {
  const x = u.data[0] as ArrayLike<number | null> | undefined;
  const sx = u.scales.x;
  if (!x || x.length === 0 || sx?.min == null || sx.max == null) return false;
  let lo = Infinity;
  let hi = -Infinity;
  for (let i = 0; i < x.length; i++) { const v = x[i]; if (v != null) { lo = Math.min(lo, v); hi = Math.max(hi, v); } }
  const pad = (hi - lo) * 0.08;
  return Number.isFinite(lo) && sx.min <= lo + pad && sx.max >= hi - pad;
}

/** The last reading of each plot's curves: the boxes ask on every frame, the answer changes with the data, the size and the scales. */
const inkOf = new WeakMap<uPlot, { data: unknown; sig: string; ink: TablePoints | null }>();

/** The plot's scales now: kind and range. A log axis moves every curve, so a table's place is decided again. */
export const scaleKinds = (u: uPlot | null | undefined): string => Object.values(u?.scales ?? {}).map((s) => s.distr ?? 1).join("");

/** The plotted curves as drawn (lib/plotInk); a plot that cannot say yet gives a sample of its points in data units. */
export function plottedPoints(u: uPlot | null | undefined): TablePoints | null {
  if (u?.over) {
    const sig = `${u.over.clientWidth}x${u.over.clientHeight}|${Object.values(u.scales ?? {}).map((s) => `${s.distr}:${s.min}:${s.max}`).join()}|${u.series?.map((s) => (s.show === false ? 0 : 1)).join("")}`;
    let held = inkOf.get(u);
    if (!held || held.data !== u.data || held.sig !== sig) inkOf.set(u, (held = { data: u.data, sig, ink: plotInk(u) }));
    if (held.ink) return held.ink;
  }
  const x = u?.data?.[0];
  if (!u || !x || x.length === 0) return null;
  const step = Math.max(1, Math.ceil(x.length / 400));
  const px: number[] = [];
  const py: number[] = [];
  for (let k = 1; k < u.data.length; k++) {
    const y = u.data[k];
    for (let i = 0; i < x.length; i += step) if (y?.[i] != null) { px.push(x[i] as number); py.push(y[i] as number); }
  }
  return px.length > 0 ? { x: px, y: py } : null;
}

/** The fit labels' boxes where plot `u` draws them (their anchors are data coordinates). */
export function drawnLabels(u: uPlot, labels: FitLabelObstacles | undefined): FitLabelObstacles | undefined {
  if (!labels?.boxes || typeof u.valToPos !== "function" || !u.over?.clientWidth) return labels;
  const drawn = labels.boxes.flatMap(({ x, y, corner, w, h }) => {
    const fx = u.valToPos(x, "x") / u.over.clientWidth, fy = u.valToPos(y, "y") / u.over.clientHeight;
    const l = corner === "tr" || corner === "br" ? fx - w : fx, t = corner === "bl" || corner === "br" ? fy - h : fy;
    return Number.isFinite(l) && Number.isFinite(t) ? [[l, t, l + w, t + h] as const] : [];
  });
  return { ...labels, drawn };
}

/** The beside column of plot `u`'s auto tables now, or null. `labels` are the fit labels' obstacles (the focused plot only). */
export function besideFor(
  stage: HTMLElement, u: uPlot, layers: readonly GraphLayer[], labels?: () => FitLabelObstacles,
  /** `row`: the element holding every panel of a multi-panel view (they narrow together, so the share is the row's); `u` is one panel of it. */
  row?: HTMLElement | null,
): BesideLayout | null {
  const mine = plotsOf(states, stage);
  const prev = mine.get(u);
  const host = u.root?.parentElement;
  const tables = layers.flatMap((l) => (l.kind === "table" && l.auto ? [{ id: l.id, rows: l.rows }] : []));
  if (!host || tables.length === 0) {
    if (prev) { mine.delete(u); publish(stage); }
    return null;
  }
  const given = Number.parseFloat(stage.style.getPropertyValue(ROOM_VAR)) || 0; // what the stage's panels have given up now
  const rowFull = row && row.clientWidth > 0 ? row.clientWidth + given : 0; // the row as wide as it was before it gave room
  const frameFull = rowFull ? (host.clientWidth * rowFull) / row!.clientWidth : host.clientWidth + given; // the panel's width in it
  const w = Math.round(frameFull / STEP_PX);
  const h = Math.round(u.over.clientHeight / STEP_PX);
  const ids = prev && prev.layers === layers ? prev.ids : tables.map((t) => `${t.id}:${t.rows.length}:${t.rows.flat().join("|")}`).join(";");
  const basis = `${w}x${h}|${u.data.length}|${u.data[0]?.length ?? 0}`;
  const held = plotsOf(forced, stage).get(u);
  if (held && held.basis && held.basis !== basis) { plotsOf(forced, stage).delete(u); mine.delete(u); } // another size or data: ask again
  const asked = plotsOf(forced, stage).get(u);
  if (asked && !asked.basis) asked.basis = basis;
  const size = `${w}x${h}s${scaleKinds(u)}${rowFull ? `r${Math.round(rowFull / STEP_PX)}` : ""}`;
  const key = `${ids}@${size}${asked && asked.ids.size > 0 ? `|${[...asked.ids].join(",")}` : ""}`;
  const now = mine.get(u);
  if (now) now.at = Date.now();
  if (mine.size > 1) publish(stage); // a rebuilt panel's old plot has stopped asking: its room goes
  if (now && now.key === key) return now.layout;
  // A zoomed plot keeps the decision it had for these tables; only a resize or an edit of them decides again.
  if (now && now.ids === ids && !fullView(u) && now.key.split("@")[1] === size) return now.layout;
  const area = { w: w * STEP_PX - GUTTER_PX, h: h * STEP_PX };
  const layout = besideLayout(tables, area, plottedPoints(u), drawnLabels(u, labels?.()), asked && asked.ids.size > 0 ? { ids: asked.ids, share: relaxedShare } : undefined, rowFull ? rowFull - GUTTER_PX : undefined);
  mine.set(u, { key, layout, ids, layers, at: Date.now() });
  publish(stage);
  return layout;
}

/** Give the plot its width back (the last layer box went). */
export function releaseBeside(stage: HTMLElement | null | undefined): void {
  if (!stage) return;
  stage.style.removeProperty(ROOM_VAR);
  states.delete(stage);
}
