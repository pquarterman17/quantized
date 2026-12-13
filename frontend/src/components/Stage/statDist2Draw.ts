// The Stat Stage's marginal and ridgeline draws (plan item 20): which backend
// call each makes for the picked columns / groups, and the export request for
// the settled draw. Split out of `useStatStage.ts` (its 500-line ceiling).
//
// MARGINAL: Y is the value column; X is the first "extra column" (`histCols[0]`)
// or, with none, the dataset's own X column (index -1). A row needs both values
// finite, and the pairs the backend returns are the ones the screen draws and
// the export re-sends. RIDGELINE: one ridge per group the stage already resolved
// (the "group by" column, or one per plotted channel), drawn with the violin's KDE; opt-in
// `each` scales every ridge to its own peak, and the overlap / bandwidth are free numbers.
//
// MARGINAL ENCODINGS (opt-in): a group split (the stage's "group by" column), a colour column
// and a size column. A row needs every picked value finite; the pairs, ids and values the
// backend returns are what the screen draws and the export re-sends. Colour and a group split
// both colour the points, so asking for both is refused by name.
//
// CATEGORICAL COLOUR / SIZE: a text-coded column (`isCategoricalChannel`: a level table, never
// "looks integer-valued") is not a magnitude. It goes on the wire as level ids with `color_levels`
// / `size_levels` (one palette colour, one marker size per level) and the key names the levels.
// LEVEL IDS ARE GRID-WIDE: a facet panel is given `parent`, the whole plot's rows, and indexes its
// levels there, so a level keeps its id (colour, size) in every panel, on screen and in the export.

import { statFileNameWithUnit } from "./statFileName";
import type { StatplotFigureSpec } from "../../lib/api/figures";
import { statsMarginal, statsRidgeline } from "../../lib/api/statsDist2";
import { resolveCategoryLabels } from "../../lib/barlayout";
import { categoryLevels, isCategoricalChannel } from "../../lib/categorical";
import { marginalBinFields, marginalBoxFields, marginalKindFields, ridgeLookDraw, ridgeLookWire, type Dist2Extra } from "../../lib/statDist2Extra";
import type { MarginalEncodings, MarginalKind } from "../../lib/statMarginal";
import { ridgeWindow, type RidgeBw } from "../../lib/statRidgeline";
import type { GroupSpec } from "../../lib/statschooser";
import type { DataStruct } from "../../lib/types";
import type { MarginalDraw } from "./statRenderMarginal";
import type { RidgelineDraw } from "./statRenderRidgeline";

export interface MarginalPicks {
  /** The Y column (the stage's value column). */
  yCol: number;
  /** The "extra columns" pick; its first entry is X. */
  histCols: readonly number[];
  kind: MarginalKind;
  bins: string;
  /** The opt-in encodings: the "group by" column when the strips split by group, the colour-by
   *  and size-by columns (null / absent: off). */
  groupCol?: number | null;
  colorCol?: number | null;
  sizeCol?: number | null;
  /** A facet panel's whole plot (every panel's rows): its levels are indexed there, not in the panel. */
  parent?: DataStruct;
  /** Columns the user typed nominal / ordinal (`channelTypes`) that carry no level table: their distinct values are the levels. */
  categorical?: readonly number[];
  /** The opt-in marginal bin width per axis (absent: the named rule `bins`). */
  extra?: Pick<Dist2Extra, "binX" | "binY" | "boxQuantile" | "kindRight" | "xTitle" | "yTitle">;
}

/** The most levels a categorical colour / size column may have (one palette colour / size each). */
export const MAX_COLUMN_LEVELS = 64;

/** The bandwidth pick: "scott", "silverman" or a positive factor as text. */
type BwPick = string;

/** The X column a marginal plot uses: the first extra column that still exists,
 *  else the dataset's X column (-1). */
export function marginalXCol(histCols: readonly number[], width: number): number {
  return histCols.find((c) => c >= 0 && c < width) ?? -1;
}

export const columnOf = (d: DataStruct, i: number): number[] => (i < 0 ? d.time : d.values.map((r) => r[i]));
/** The label under the dataset's own X: an Origin import names it (`x_column_long` / `x_column_name`, the
 *  title Origin's `%(?X)` expands to, F-149); any other dataset keeps the generic "x". */
function originXLabel(d: DataStruct): string {
  const m = (d.metadata ?? {}) as Record<string, unknown>;
  return m.origin_book ? String(m.x_column_long || m.x_column_name || "x") : "x";
}

export const labelOf = (d: DataStruct, i: number): string => (i < 0 ? "x" : (d.labels[i] ?? `column ${i}`));

/** The picked group / colour / size columns that exist in `data` (else null). */
function pickedCols(data: DataStruct, o: MarginalPicks) {
  const width = data.labels.length;
  const col = (c: number | null | undefined) => (c != null && c >= -1 && c < width ? c : null);
  return { g: col(o.groupCol), c: col(o.colorCol), s: col(o.sizeCol) };
}

/** Rows with x, y and every picked column finite. */
function keptRows(data: DataStruct, o: MarginalPicks, xs: number[], ys: number[]): boolean[] {
  const { g, c, s } = pickedCols(data, o);
  const picked = [g, c, s].filter((v): v is number => v != null).map((v) => columnOf(data, v));
  return xs.map((x, i) => Number.isFinite(x) && Number.isFinite(ys[i]) && picked.every((v) => Number.isFinite(v[i])));
}

/** The encodings' rows and wire arrays for the complete (x, y) pairs; throws the reason a
 *  contradictory or unusable pick cannot draw. */
function marginalEncodings(data: DataStruct, o: MarginalPicks, xs: number[], ys: number[]) {
  const { g, c, s } = pickedCols(data, o);
  if (g != null && c != null) throw new Error("a group split and a colour column both colour the points: pick one of them");
  const keep = keptRows(data, o, xs, ys);
  const pick = (col: number) => columnOf(data, col).filter((_, i) => keep[i]);
  // the level ids index the whole plot's levels (a facet panel: every panel's rows)
  const whole = o.parent ?? data;
  const wholeKeep = o.parent ? keptRows(whole, o, columnOf(whole, marginalXCol(o.histCols, whole.labels.length)), columnOf(whole, o.yCol)) : keep;
  const levelsOf = (col: number) => {
    const there = new Set(columnOf(whole, col).filter((_, i) => wholeKeep[i]));
    const codes = categoryLevels(whole, col).filter((l) => there.has(l));
    return { codes, labels: resolveCategoryLabels(whole, col, codes) };
  };
  const enc: MarginalEncodings = {};
  const encode = (col: number, key: "color" | "size", label: string) => {
    if (!isCategoricalChannel(data, col) && !o.categorical?.includes(col)) return Object.assign(enc, { [key]: pick(col), [`${key}_label`]: label });
    const { codes, labels } = levelsOf(col);
    if (codes.length > MAX_COLUMN_LEVELS) throw new Error(`${label} has more than ${MAX_COLUMN_LEVELS} levels: too many to give each its own ${key === "color" ? "colour" : "size"}`);
    return Object.assign(enc, { [key]: pick(col).map((v) => codes.indexOf(v)), [`${key}_label`]: label, [`${key}_levels`]: labels });
  };
  if (g != null) {
    const { codes, labels } = levelsOf(g);
    enc.group = pick(g).map((v) => codes.indexOf(v));
    enc.group_labels = labels;
  }
  if (c != null) encode(c, "color", labelOf(data, c));
  if (s != null) encode(s, "size", labelOf(data, s));
  return { keep, enc };
}

/** The marginal draw; rejects with the reason it cannot draw. */
export async function computeMarginalDraw(data: DataStruct, o: MarginalPicks): Promise<MarginalDraw> {
  const xCol = marginalXCol(o.histCols, data.labels.length);
  const xs = columnOf(data, xCol);
  const ys = columnOf(data, o.yCol);
  const { keep, enc: encs } = marginalEncodings(data, o, xs, ys);
  const enc = { ...encs, ...marginalBinFields(o.extra), ...marginalBoxFields(o.extra), ...marginalKindFields(o.kind, o.extra) }; // the strips' own bins ride the wire and the export request
  const x = xs.filter((_, i) => keep[i]);
  const y = ys.filter((_, i) => keep[i]);
  if (x.length < 2) throw new Error("need ≥ 2 rows with both x and y finite");
  const wire = await statsMarginal(x, y, o.kind, o.bins, enc);
  const xLabel = o.extra?.xTitle || (xCol < 0 ? originXLabel(data) : labelOf(data, xCol)); // an Origin page's own axis titles win
  return { mode: "marginal", wire, xLabel, yLabel: o.extra?.yTitle || labelOf(data, o.yCol), enc };
}

/** The bandwidth the wire takes: a rule, or the numeric factor a pick spells. */
export const ridgeBwOf = (pick: string): RidgeBw => (pick === "scott" || pick === "silverman" ? pick : Number(pick));

/** Throws naming the first group a KDE cannot be made of (it needs two distinct values). */
export function checkDensityGroups(groups: readonly GroupSpec[]): void {
  for (const g of groups) {
    if (g.values.length < 2 || Math.min(...g.values) === Math.max(...g.values)) {
      throw new Error(`"${g.label}" needs at least 2 distinct values for a density`);
    }
  }
}

/** The ridgeline draw for the resolved groups; rejects naming a group that has
 *  no density (a KDE needs two distinct values). `universe` (a facet panel): the labels of every
 *  group of the whole plot in plot order; a ridge's colour is its label's place there, so a level
 *  keeps one colour in every panel (absent: each ridge by its position, the flat plot). */
export async function computeRidgelineDraw(
  groups: readonly GroupSpec[],
  valueLabel: string,
  overlap: number,
  bwPick: BwPick,
  each = false,
  universe?: readonly string[],
  extra?: Dist2Extra,
): Promise<RidgelineDraw> {
  checkDensityGroups(groups);
  const bw = ridgeBwOf(bwPick);
  const values = groups.map((g) => g.values);
  const look = ridgeLookDraw(extra);
  const wire = await statsRidgeline(values, bw, look.cut);
  ridgeWindow(wire.domain, look.xMin, look.xMax); // a window with no width refuses here, with its reason, before anything draws
  const levels = universe ? groups.map((g) => universe.indexOf(g.label)) : null;
  return {
    mode: "ridgeline", wire, labels: groups.map((g) => g.label), groups: values, overlap, bw, valueLabel: extra?.ridgeTitle ?? (extra?.xTitle === "" ? "" : valueLabel), ...(each ? { each } : {}),
    ...(extra?.ridgeColors ? { colors: extra.ridgeColors } : {}), ...(extra?.ridgeLegend ? { legend: true } : {}), ...look,
    ...(levels && levels.every((k) => k >= 0) ? { colorLevels: levels } : {}),
  };
}

/** The export request for a settled marginal / ridgeline draw, else null. */
export function dist2ExportSpec(
  draw: { mode: string } | null,
  bins: string,
  fmt: string,
): StatplotFigureSpec | null {
  if (draw?.mode === "marginal") {
    const d = draw as MarginalDraw;
    return {
      kind: "marginal", data: [d.wire.x, d.wire.y], labels: [d.xLabel, d.yLabel], bins, fmt,
      marginal: { kind: d.wire.kind, ...d.enc }, x_label: d.xLabel, y_label: d.yLabel,
      filename: statFileNameWithUnit("marginal", d.yLabel, "vs", d.xLabel),
    };
  }
  if (draw?.mode === "ridgeline") {
    const d = draw as RidgelineDraw;
    return {
      kind: "ridgeline", data: d.groups, labels: d.labels, fmt, ...(d.colorLevels ? { color_levels: d.colorLevels } : {}), ridgeline: { overlap: d.overlap, bw: d.bw, ...(d.colors ? { colors: d.colors } : {}), ...(d.legend ? { legend: true } : {}), ...(d.each ? { each: true } : {}), ...(d.sharedMax != null && !d.each ? { d_max: d.sharedMax } : {}), ...ridgeLookWire(d) },
      x_label: d.valueLabel, filename: statFileNameWithUnit("ridgeline", d.valueLabel),
    };
  }
  return null;
}
