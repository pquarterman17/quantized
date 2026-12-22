// Model pane: the pure side of the layer block's look (no React, no store): the drawn heights, each layer's stable
// colour, which columns show, and which cells a constraint ties.

import { isDomainTie } from "../../../lib/reflWsDomain";
import type { LayerField, WsConstraint, WsLayer } from "./reflWsTypes";

/** One table row, in px (the drawing's height is the rows' height). */
export const ROW_H = 26;
/** The slim stack drawing's width. */
export const STACK_W = 44;
const GAP = 2;
const END_H = 12;
const MIN_FILM_H = 10;
/** The theme's series tokens a film may take. `--series-1` is the accent, which marks the selection. */
const FIRST_SERIES = 2;
const SERIES_COUNT = 7;

/** A film's stable colour slot (2..8), from its id and never its position, so a reorder keeps it. */
export function filmSeries(id: string): number {
  const digits = /(\d+)$/.exec(id);
  let n = digits ? Number(digits[1]) : 0;
  if (!digits) for (let i = 0; i < id.length; i++) n = (n * 31 + id.charCodeAt(i)) % 9973;
  return FIRST_SERIES + (n % SERIES_COUNT);
}

export type LayerKind = "ambient" | "film" | "substrate";

export function layerKind(index: number, count: number): LayerKind {
  return index === 0 ? "ambient" : index === count - 1 ? "substrate" : "film";
}

/** The CSS custom property a layer's swatch and block read (films only; the ends have fixed looks). */
export function layerColorVar(layer: WsLayer, index: number, count: number): string | undefined {
  return layerKind(index, count) === "film" ? `var(--series-${filmSeries(layer.id)})` : undefined;
}

/** A table row's place in the layer block, in px from the block's top. */
export interface RowBox {
  id: string;
  top: number;
  height: number;
}

/** One repeat group as the drawing sees it: rows `first..last`, written `count` times. */
export interface DrawGroup {
  first: number;
  last: number;
  count: number;
}

/** One drawn block: layers `first..last` (inclusive) that the drawing sizes as a unit. A plain layer is its own block;
 *  a repeat group is one block over its rows, `count` repeats of them (sized by the whole stack's thickness). */
export interface DrawBlock {
  first: number;
  last: number;
  count: number;
}

export function drawBlocks(layers: readonly WsLayer[], groups: readonly DrawGroup[] = []): DrawBlock[] {
  const out: DrawBlock[] = [];
  for (let i = 0; i < layers.length; i++) {
    const g = groups.find((x) => x.first === i && x.last >= x.first);
    if (g) {
      out.push({ first: g.first, last: g.last, count: g.count });
      i = g.last;
    } else out.push({ first: i, last: i, count: 1 });
  }
  return out;
}

/** How many repeats of a group the drawing shows: a few, in proportion, never the whole 40. */
export const MAX_SHOWN_REPEATS = 3;
const MIN_STRIPE_H = 4;

export const shownRepeats = (count: number): number => Math.max(1, Math.min(count, MAX_SHOWN_REPEATS));

/** Drawn heights per layer inside `total` px: the ambient and the substrate are fixed slivers, the films' blocks share
 *  the rest in proportion to thickness (a group in proportion to all its repeats), none under the readable minimum
 *  (what it takes is taken from the thicker ones). */
export function layerHeights(layers: WsLayer[], total: number, groups: readonly DrawGroup[] = []): number[] {
  const n = layers.length;
  const blocks = drawBlocks(layers, groups);
  const films = blocks.filter((b) => b.first > 0 && b.last < n - 1);
  const end = Math.min(END_H, Math.max(4, (total - GAP * (blocks.length - 1)) / 4));
  const avail = Math.max(0, total - 2 * end - GAP * (blocks.length - 1));
  if (films.length === 0) return [Math.max(end, (total - GAP) / 2), Math.max(end, (total - GAP) / 2)];
  const thick = (k: number): number => Math.max(1, layers[k].thickness.value);
  const w = films.map((b) => {
    let t = 0;
    for (let i = b.first; i <= b.last; i++) t += thick(i);
    return t * b.count;
  });
  const want = films.map((b) => (b.count > 1 || b.last > b.first ? Math.max(MIN_FILM_H * (b.last - b.first + 1), MIN_STRIPE_H * (b.last - b.first + 1) * shownRepeats(b.count)) : MIN_FILM_H));
  const scale = Math.min(1, avail / want.reduce((a, x) => a + x, 0));
  const min = want.map((x) => x * scale);
  const h = new Array<number>(films.length).fill(0);
  const pinned = new Array<boolean>(films.length).fill(false);
  for (let pass = 0; pass < films.length; pass++) {
    const free = w.reduce((a, x, i) => a + (pinned[i] ? 0 : x), 0);
    const room = avail - pinned.reduce((a, p, i) => a + (p ? min[i] : 0), 0);
    let again = false;
    w.forEach((x, i) => {
      if (pinned[i]) return;
      h[i] = (room * x) / free;
      if (h[i] < min[i]) {
        pinned[i] = true;
        again = true;
      }
    });
    if (!again) break;
  }
  const out = [end];
  films.forEach((b, i) => {
    const bh = pinned[i] ? min[i] : h[i];
    const members = b.last - b.first + 1;
    // The block's height is shared by its rows (by thickness); the gaps between the rows are part of it.
    const inner = bh - GAP * (members - 1);
    let t = 0;
    for (let k = b.first; k <= b.last; k++) t += thick(k);
    for (let k = b.first; k <= b.last; k++) out.push(members === 1 ? bh : (inner * thick(k)) / t);
  });
  out.push(end);
  return out;
}

/** The stripes of a group, per member row: `count` shown periods, each member a share of the period by its thickness.
 *  `y`/`h` are the layer tops and heights of `layerTops`. */
export function groupStripes(layers: readonly WsLayer[], y: readonly number[], h: readonly number[], g: DrawGroup): { y: number; h: number }[][] {
  const k = shownRepeats(g.count);
  const top = y[g.first];
  const height = y[g.last] + h[g.last] - top;
  const period = height / k;
  const t = layers.slice(g.first, g.last + 1).map((l) => Math.max(1, l.thickness.value));
  const sum = t.reduce((a, x) => a + x, 0);
  return t.map((tm, m) => {
    const before = t.slice(0, m).reduce((a, x) => a + x, 0);
    return Array.from({ length: k }, (_, r) => ({ y: top + r * period + (period * before) / sum, h: (period * tm) / sum }));
  });
}

export function layerTops(layers: WsLayer[], total: number, groups: readonly DrawGroup[] = []): { y: number[]; h: number[] } {
  const h = layerHeights(layers, total, groups);
  const y: number[] = [];
  let at = 0;
  for (const hh of h) {
    y.push(at);
    at += hh + GAP;
  }
  return { y, h };
}

export const STACK_GAP = GAP;

/** The index a dragged film lands on when its centre sits at `centre`. */
export function dropIndex(layers: WsLayer[], from: number, centre: number, total: number, groups: readonly DrawGroup[] = []): number {
  const { y, h } = layerTops(layers, total, groups);
  let before = 0;
  for (let i = 1; i < layers.length - 1; i++) {
    if (i !== from && y[i] + h[i] / 2 < centre) before++;
  }
  return 1 + before;
}

// ── columns ─────────────────────────────────────────────────────────────────

const TOUCHED = (p: { value: number; vary: boolean; min: number | null; max: number | null } | undefined): boolean =>
  p !== undefined && (p.value !== 0 || p.vary || p.min !== null || p.max !== null);

/** True when the absorption (iSLD) of any layer is in use: a value other than 0, free, bounded, set for a sample, a graded
 *  profile with absorption knots, or the target of a constraint. The column must show then, since a hidden value would be
 *  a model nobody can see. It may hide only while every value is 0 and fixed, unbounded and unconstrained. */
export function absorptionInUse(layers: readonly WsLayer[], constraints: readonly WsConstraint[]): boolean {
  // The ties that make a second stack a magnetic domain touch every field, absorption included: they are not a use of it.
  if (constraints.some((c) => !isDomainTie(c) && /\bisld$/.test(c.target))) return true;
  return layers.some(
    (l) =>
      TOUCHED(l.isld) ||
      Object.values(l.perSample).some((o) => o?.isld !== undefined) ||
      (l.graded?.isld?.length ?? 0) > 0 ||
      Object.keys(l.knotSettings ?? {}).some((k) => k.startsWith("isld")),
  );
}

/** The columns a table shows from its field list: absorption only when it is in use or turned on by hand. */
export function shownColumns(fields: LayerField[], absorption: boolean): LayerField[] {
  return absorption ? fields : fields.filter((f) => f !== "isld");
}

// ── tied cells ──────────────────────────────────────────────────────────────

const TARGET = /^(?:(S[1-8]|B)\.)?L(\d+)\.(thickness|sld|isld|roughness|msld|mangle)$/;

export const tiedKey = (layerId: string, sample: string, field: LayerField): string => `${layerId}|${sample}|${field}`;

/** Cells a constraint sets, by `tiedKey`, with the expression in layer names. `stack` "B" reads the mixture's second
 *  stack (targets `B.L1.sld`), otherwise the first stack's (`L1.sld`, `S2.L1.sld`). */
export function tiedCells(
  constraints: readonly WsConstraint[],
  layers: readonly WsLayer[],
  friendly: (text: string) => string,
  stack?: "B",
): Map<string, string> {
  const out = new Map<string, string>();
  for (const c of constraints) {
    const m = TARGET.exec(c.target);
    if (!m) continue;
    const second = m[1] === "B";
    if (second !== (stack === "B")) continue;
    const layer = layers[Number(m[2])];
    if (!layer) continue;
    out.set(tiedKey(layer.id, second ? "S1" : (m[1] ?? "S1"), m[3] as LayerField), friendly(c.expr));
  }
  return out;
}

// ── widths ──────────────────────────────────────────────────────────────────

/** The table's fixed columns and one value cell (a number, its dot and padding), in px; reflModelPane.css uses the same. */
export const NAME_COL_W = 56;
export const ACTION_COL_W = 72;
export const CELL_W = 70;

/** The width the first sample's columns need with the dot beside each number. When the pane is narrower the dots go
 *  under their numbers (taller rows) rather than a column or a row button leaving the pane. */
/** The name column takes the room left over, up to this wide. */
export const NAME_COL_MAX = 120;

export function inlineNeed(columns: number): number {
  return NAME_COL_W + ACTION_COL_W + columns * CELL_W;
}
