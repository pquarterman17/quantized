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
import type { TablePoints } from "../../lib/tableAutoFit";

/** The plot host's width the frame does not use: the Y axis, its title and the right padding. */
const GUTTER_PX = 90;
const STEP_PX = 16;
const ROOM_VAR = "--qz-table-room";

interface State { key: string; layout: BesideLayout | null; ids: string; layers: readonly GraphLayer[] }
const states = new WeakMap<HTMLElement, State>();
/** Tables that must stand beside the plot because inside it they would cover the legend (Stage/tableLegendLive asks), and the plot's
 *  size and data they were asked at: a resize or other data asks again. */
const forced = new WeakMap<HTMLElement, { ids: Set<string>; basis: string }>();
let relaxedShare = 0.4;

/** Ask for `id` beside the plot, the plot keeping only `share` of its width (lib/tableLegendRule BESIDE_RELAXED_SHARE). True when newly asked. */
export function forceBeside(stage: HTMLElement, id: string, share: number): boolean {
  relaxedShare = share;
  const f = forced.get(stage);
  if (f?.ids.has(id)) return false;
  const next = f ?? { ids: new Set<string>(), basis: "" };
  next.ids.add(id);
  forced.set(stage, next);
  states.delete(stage); // decided again, with this table beside
  return true;
}

/** Whether `id` was asked beside the plot (so a table still inside has nowhere to go). */
export const wasForced = (stage: HTMLElement, id: string): boolean => forced.get(stage)?.ids.has(id) ?? false;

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

/** The plotted curves' points (data units), a sample. */
export function plottedPoints(u: uPlot | null | undefined): TablePoints | null {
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

/** The beside column of `stage`'s auto tables now, or null. `labels` are the fit labels' obstacles (the focused plot only). */
export function besideFor(
  stage: HTMLElement, u: uPlot, layers: readonly GraphLayer[], labels?: () => FitLabelObstacles,
  /** `row`: the element holding every panel of a multi-panel view (they narrow together, so the share is the row's); `u` is one panel of it. */
  row?: HTMLElement | null,
): BesideLayout | null {
  const prev = states.get(stage);
  const host = u.root?.parentElement;
  const tables = layers.flatMap((l) => (l.kind === "table" && l.auto ? [{ id: l.id, rows: l.rows }] : []));
  if (!host || tables.length === 0) {
    if (prev) { stage.style.removeProperty(ROOM_VAR); states.delete(stage); }
    return null;
  }
  const given = prev?.layout?.room ?? 0;
  const rowFull = row && row.clientWidth > 0 ? row.clientWidth + given : 0; // the row as wide as it was before it gave room
  const frameFull = rowFull ? (host.clientWidth * rowFull) / row!.clientWidth : host.clientWidth + given; // the panel's width in it
  const w = Math.round(frameFull / STEP_PX);
  const h = Math.round(u.over.clientHeight / STEP_PX);
  const ids = prev && prev.layers === layers ? prev.ids : tables.map((t) => `${t.id}:${t.rows.length}:${t.rows.flat().join("|")}`).join(";");
  const basis = `${w}x${h}|${u.data.length}|${u.data[0]?.length ?? 0}`;
  const held = forced.get(stage);
  if (held && held.basis && held.basis !== basis) { forced.delete(stage); states.delete(stage); } // another size or data: ask again
  const asked = forced.get(stage);
  if (asked && !asked.basis) asked.basis = basis;
  const size = `${w}x${h}${rowFull ? `r${Math.round(rowFull / STEP_PX)}` : ""}`;
  const key = `${ids}@${size}${asked && asked.ids.size > 0 ? `|${[...asked.ids].join(",")}` : ""}`;
  if (prev && prev.key === key) return prev.layout;
  // A zoomed plot keeps the decision it had for these tables; only a resize or an edit of them decides again.
  if (prev && prev.ids === ids && !fullView(u) && prev.key.split("@")[1] === size) return prev.layout;
  const area = { w: w * STEP_PX - GUTTER_PX, h: h * STEP_PX };
  const layout = besideLayout(tables, area, plottedPoints(u), labels?.(), asked && asked.ids.size > 0 ? { ids: asked.ids, share: relaxedShare } : undefined, rowFull ? rowFull - GUTTER_PX : undefined);
  states.set(stage, { key, layout, ids, layers });
  if (layout) stage.style.setProperty(ROOM_VAR, `${layout.room}px`);
  else stage.style.removeProperty(ROOM_VAR);
  return layout;
}

/** Give the plot its width back (the last layer box went). */
export function releaseBeside(stage: HTMLElement | null | undefined): void {
  if (!stage) return;
  stage.style.removeProperty(ROOM_VAR);
  states.delete(stage);
}
