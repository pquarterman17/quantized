// The ONE place that turns a categorical / text group's CODES back into its level NAMES for a result.
//
// A group column reaches a test as numbers: `withTextGroupData` (lib/groupableColumns) codes a text column
// 0, 1, 2, ... and keeps the names in `cat_levels[col]`. A result built from those codes (the seasonal
// Mann-Kendall Seasons table, the X-bar / R points) would show "0".."3" or "1".."12" unless the builder maps
// them back. Every result builder that takes a text group calls `groupLevelName` / `subgroupNames` here, so
// no two of them name a level differently.
//
// ORDER (one rule for the three places a text group is listed): the levels run in order of FIRST APPEARANCE
// down the whole sheet. That is the code order, the order of `facetSlices`' panels for a text facet
// (lib/facet.ts, pinned in `textGroupNames.test.ts`), the seasons table (the backend lists seasons by code)
// and the control-chart subgroups (`orderedSubgroups`: by code, not by first appearance among the rows a
// range or a blank cell left). A numeric group column has no names and keeps its own order.
//
// Imported by the statistical-tests builders and result tables only (a lazy chunk), never by an eager module.

import type { DataStruct } from "./types";

/** The names of one group column, indexed by code. */
export interface GroupNaming {
  levels: readonly string[];
  /** The code of each group a request lists, in the order it lists them (control-chart subgroups). */
  order?: readonly number[];
}

/** The naming of column `col` of `data`, or undefined when it is a plain numeric column (nothing to name). */
export function groupNaming(data: DataStruct, col: number, order?: readonly number[]): GroupNaming | undefined {
  const levels = col >= 0 ? data.cat_levels?.[col] : undefined;
  if (!levels || levels.length === 0) return undefined;
  return { levels, ...(order ? { order } : {}) };
}

/** The level name behind `code`; the code itself, untouched, when it names no level (so a numeric season
 *  column keeps showing its own values). */
export function groupLevelName(naming: GroupNaming | undefined, code: number | string): string | number {
  const n = typeof code === "number" ? code : Number(code);
  const name = naming && Number.isInteger(n) ? naming.levels[n] : undefined;
  return name ?? code;
}

/** The name of each subgroup of a control chart, in chart order; undefined when the chart's groups have none. */
export function subgroupNames(naming: GroupNaming | undefined): string[] | undefined {
  return naming?.order?.map((code) => String(groupLevelName(naming, code)));
}

/** Rows grouped by `codes` for a control chart, in the group order above: named groups by code, unnamed ones
 *  by first appearance (their old behaviour). Returns the groups and each group's code. */
export function orderedSubgroups(
  values: readonly number[], codes: readonly number[], named: boolean,
): { groups: number[][]; order: number[] } {
  const byCode = new Map<number, number[]>();
  values.forEach((v, i) => {
    const g = byCode.get(codes[i]);
    if (g) g.push(v); else byCode.set(codes[i], [v]);
  });
  const order = [...byCode.keys()];
  if (named) order.sort((a, b) => a - b);
  return { groups: order.map((c) => byCode.get(c)!), order };
}
