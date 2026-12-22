// Model pane: the pure side of the layer block's look (no React, no store): each layer's stable
// colour, which columns show, and which cells a constraint ties.

import { isDomainTie } from "../../../lib/reflWsDomain";
import type { LayerField, WsConstraint, WsLayer } from "./reflWsTypes";

/** One table row, in px (the drawing's height is the rows' height). */
export const ROW_H = 26;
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

/** True when some layer declares this dead layer (or a constraint sets one): the column must show, as a hidden value would be a model nobody can see. */
export function deadInUse(layers: readonly WsLayer[], field: "dead_above" | "dead_below"): boolean {
  return layers.some((l) => l[field] !== undefined || Object.values(l.perSample).some((c) => c?.[field] !== undefined));
}

/** The columns a table shows from its field list: absorption only when it is in use or turned on by hand. */
export function shownColumns(fields: LayerField[], absorption: boolean): LayerField[] {
  return absorption ? fields : fields.filter((f) => f !== "isld");
}

// ── tied cells ──────────────────────────────────────────────────────────────

const TARGET = /^(?:(S[1-8]|B)\.)?L(\d+)\.(thickness|sld|isld|roughness|msld|mangle|dead_above|dead_below)$/;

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
