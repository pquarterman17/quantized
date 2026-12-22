// Reflectometry workspace: the sample strip under the SLD plot. Pure: no React, no store.
//
// The strip is the stack drawn at its TRUE depth, on the SLD plot's own axis (the distance from the substrate surface,
// lib/reflDepth.ts): the substrate on the left from minus infinity to 0, the films from the substrate up, the ambient from the
// top of the stack to plus infinity. `stripOf` says where each layer lies in Å; `stripRects` turns that into pixels with the
// plot's frame (its plot area and the range it shows), so the strip lines up with the axis at any width and zoom.
// Every repeat of a superlattice is its own segment, with one bracket over the group. Thin layers are slivers: unnamed,
// named on hover, with a hit area of at least `MIN_HIT` px that takes its room from neighbours that have some to spare.

import { orderedGroups } from "../../../lib/reflWsRepeat";
import type { PlotFrame } from "../SmallUPlot";
import { filmSeries, layerKind, type LayerKind } from "./layerLook";
import type { SampleId, WsLayer, WsRepeat } from "./reflWsTypes";

/** The smallest hit area of a segment, px. */
export const MIN_HIT = 8;

export interface StripLayer {
  /** Unique within the strip (a repeat of a layer has its own). */
  key: string;
  /** The layer's id in the model (what a click selects); every repeat of a row has the same. */
  layerId: string;
  name: string;
  kind: LayerKind;
  /** Distance from the substrate surface, Å; the substrate starts at -Infinity and the ambient ends at Infinity. */
  from: number;
  to: number;
  /** Which repeat of its group this is (0-based from the surface side), and of how many. */
  repeat?: { index: number; of: number };
  /** The film's colour slot (`--series-N`); the ends have none. */
  series?: number;
  /** The magnetic dead layers of this film, Å (a layer that declares none has none): at its surface side and at its substrate side. */
  dead?: { above: number; below: number };
}

export interface StripBracket {
  key: string;
  from: number;
  to: number;
  count: number;
}

export interface Strip {
  layers: StripLayer[];
  brackets: StripBracket[];
  /** Summed film thickness, Å. */
  total: number;
}

/** The dead layers a film declares for a data set (its own cell, else the first data set's), or none. */
const deadOf = (l: WsLayer, sample: SampleId): StripLayer["dead"] => {
  const above = l.perSample[sample]?.dead_above?.value ?? l.dead_above?.value;
  const below = l.perSample[sample]?.dead_below?.value ?? l.dead_below?.value;
  return above === undefined && below === undefined ? undefined : { above: Math.max(0, above ?? 0), below: Math.max(0, below ?? 0) };
};

const thicknessOf = (l: WsLayer, sample: SampleId): number => Math.max(0, l.perSample[sample]?.thickness?.value ?? l.thickness.value);

/** The stack of one data set (its sample's thicknesses) laid out from the substrate. A repeat group's periods drift linearly
 *  from the first (the surface side) to the last, centred on the mean period the table lists (calc/refl_drift.py). */
export function stripOf(layers: readonly WsLayer[], repeats: readonly WsRepeat[] | undefined, sample: SampleId = "S1"): Strip {
  const n = layers.length;
  if (n < 2) return { layers: [], brackets: [], total: 0 };
  const groups = orderedGroups(layers, repeats);
  // Rows top to bottom, each with its thickness; a group's rows expand to `count` periods.
  const periods: { row: number; thickness: number; repeat?: { index: number; of: number }; group?: WsRepeat }[] = [];
  for (let i = 1; i < n - 1; i++) {
    const hit = groups.find((g) => g.span.first === i);
    if (!hit) {
      periods.push({ row: i, thickness: thicknessOf(layers[i], sample) });
      continue;
    }
    const count = hit.group.count;
    const drift = hit.group.drift?.on ? hit.group.drift.thickness.value : 0;
    for (let p = 0; p < count; p++) {
      const f = 1 + (count > 1 ? drift * ((p - (count - 1) / 2) / (count - 1)) : 0);
      for (let r = hit.span.first; r <= hit.span.last; r++) periods.push({ row: r, thickness: thicknessOf(layers[r], sample) * f, repeat: { index: p, of: count }, group: hit.group });
    }
    i = hit.span.last;
  }
  const out: StripLayer[] = [];
  const brackets: StripBracket[] = [];
  let at = 0;
  // From the substrate up: the last period of the list is the nearest to it.
  for (let k = periods.length - 1; k >= 0; k--) {
    const p = periods[k];
    const l = layers[p.row];
    out.push({ key: `${l.id}${p.repeat ? `#${p.repeat.index}` : ""}`, layerId: l.id, name: l.name, kind: "film", from: at, to: at + p.thickness, ...(p.repeat ? { repeat: p.repeat } : {}), series: filmSeries(l.id), ...(deadOf(l, sample) ? { dead: deadOf(l, sample) } : {}) });
    at += p.thickness;
  }
  for (const g of groups) {
    const mine = out.filter((s) => s.repeat && layers.slice(g.span.first, g.span.last + 1).some((l) => l.id === s.layerId));
    if (mine.length) brackets.push({ key: g.group.id, from: Math.min(...mine.map((s) => s.from)), to: Math.max(...mine.map((s) => s.to)), count: g.group.count });
  }
  const sub = layers[n - 1];
  const amb = layers[0];
  return {
    layers: [
      { key: sub.id, layerId: sub.id, name: sub.name, kind: layerKind(n - 1, n), from: -Infinity, to: 0 },
      ...out,
      { key: amb.id, layerId: amb.id, name: amb.name, kind: layerKind(0, n), from: at, to: Infinity },
    ],
    brackets,
    total: at,
  };
}

// ── pixels ──────────────────────────────────────────────────────────────────

export interface StripRect {
  layer: StripLayer;
  /** The segment as drawn: left edge and width in px of the strip's own box. */
  x: number;
  w: number;
  /** The area that answers a click or a pointer: at least MIN_HIT wide where there is room, never overlapping another. */
  hitX: number;
  hitW: number;
  /** A name fits inside the segment. */
  named: boolean;
}

/** Where a depth lies, px of the strip's box: the plot area's left edge plus its share of the width. */
export function xOfDepth(frame: PlotFrame, depth: number): number {
  return frame.left + ((depth - frame.min) / (frame.max - frame.min)) * frame.width;
}

/** The depth under a pixel of the strip's box. */
export function depthOfX(frame: PlotFrame, x: number): number {
  return frame.min + ((x - frame.left) / frame.width) * (frame.max - frame.min);
}

/** Estimated width of a name in the strip's small type, px. */
export const nameWidth = (name: string): number => name.length * 6.4 + 10;

/** The segments of a strip on a plot's frame: those inside the shown range, cut to the plot area. The hit areas tile the
 *  plot area; a sliver is widened to MIN_HIT by taking from the neighbours that are wider than MIN_HIT. */
export function stripRects(strip: Strip, frame: PlotFrame): StripRect[] {
  if (!(frame.max > frame.min) || !(frame.width > 0)) return [];
  const right = frame.left + frame.width;
  const cut = (v: number): number => Math.min(right, Math.max(frame.left, v));
  const shown = strip.layers
    .map((layer) => ({ layer, a: cut(Number.isFinite(layer.from) ? xOfDepth(frame, layer.from) : -Infinity), b: cut(Number.isFinite(layer.to) ? xOfDepth(frame, layer.to) : Infinity) }))
    .filter((s) => s.b - s.a > 0 || (s.b === s.a && false));
  // Edges: segment i spans edge[i] .. edge[i+1].
  const edges = shown.map((s) => s.a);
  edges.push(shown.length ? shown[shown.length - 1].b : frame.left);
  const hit = [...edges];
  const width = (i: number): number => hit[i + 1] - hit[i];
  const order = shown.map((_, i) => i).sort((a, b) => width(a) - width(b));
  for (const i of order) {
    let need = MIN_HIT - width(i);
    if (need <= 0) continue;
    const spare = (j: number): number => (j < 0 || j >= shown.length ? 0 : Math.max(0, width(j) - MIN_HIT));
    const left = Math.min(spare(i - 1), need / 2 + Math.max(0, need / 2 - spare(i + 1)));
    const rightTake = Math.min(spare(i + 1), need - left);
    const back = Math.min(spare(i - 1) - left, need - left - rightTake);
    const l = left + Math.max(0, back);
    need = l + rightTake;
    hit[i] -= l;
    hit[i + 1] += rightTake;
  }
  return shown.map((s, i) => ({ layer: s.layer, x: s.a, w: s.b - s.a, hitX: hit[i], hitW: hit[i + 1] - hit[i], named: nameWidth(s.layer.name) <= s.b - s.a }));
}

/** The brackets of a strip in px, cut to the plot area; a bracket outside the shown range is left out. */
export function bracketRects(strip: Strip, frame: PlotFrame): { key: string; x: number; w: number; count: number }[] {
  const right = frame.left + frame.width;
  return strip.brackets
    .map((b) => ({ key: b.key, a: Math.max(frame.left, xOfDepth(frame, b.from)), b: Math.min(right, xOfDepth(frame, b.to)), count: b.count }))
    .filter((b) => b.b - b.a > 1)
    .map((b) => ({ key: b.key, x: b.a, w: b.b - b.a, count: b.count }));
}

/** The next layer to select from the keyboard: `by` rows towards the surface (+1) or the substrate (-1), staying on a layer. */
export function neighbourLayer(strip: Strip, layerId: string | null, by: 1 | -1): string | null {
  const ids = strip.layers.map((l) => l.layerId).filter((id, i, all) => all.indexOf(id) === i);
  const at = layerId ? ids.indexOf(layerId) : -1;
  if (at < 0) return ids[by > 0 ? 0 : ids.length - 1] ?? null;
  return ids[Math.min(ids.length - 1, Math.max(0, at + by))];
}
