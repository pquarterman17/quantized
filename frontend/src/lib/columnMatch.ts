// The ONE column comparison every multi-sheet path uses (recipe batches, analysis batches, Fit all together): a
// wanted column (name and unit) is looked up in another sheet by name, or taken by position, and its unit is
// checked. Units are never converted; a unit one side does not state cannot disagree. A leaf with type-only
// imports, so the eager analysis-selection code can use it. Pure.

import type { DataStruct } from "./types";

export type MatchBy = "name" | "position";

export const norm = (s: string): string => s.trim().toLowerCase();
export const text = (c: { name: string; unit: string }): string => (c.unit ? `${c.name} (${c.unit})` : c.name);

/** A sheet's X column as the column list names it (`x_column_name` / `x_column_unit`). */
export function xOf(d: { data: Pick<DataStruct, "metadata"> }): { name: string; unit: string } {
  const m = d.data.metadata ?? {};
  const name = String(m["x_column_name"] ?? "").trim() || String(m["x_column_long"] ?? "").trim() || "x";
  return { name, unit: String(m["x_column_unit"] ?? "").trim() };
}

/** The file's columns, X first, for "this file has ...". */
export function fileColumnsText(d: DataStruct): string {
  const x = xOf({ data: d });
  return [text(x), ...d.labels.map((l, i) => text({ name: l, unit: d.units[i] ?? "" }))].join(", ");
}

export interface WantedColumn {
  name: string;
  unit: string;
}

/** One column of `d` for `want`: by NAME (once, in the unit asked for) or by POSITION `position` (names not
 *  compared; the unit still is). The one comparison every multi-sheet path uses (recipe batches, analysis
 *  batches, Fit all together): a refusal is the plain-words reason. Units are never converted; a unit one side
 *  does not state cannot disagree. */
export function bindColumn(want: WantedColumn, d: DataStruct, matchBy: MatchBy, position: number, compareUnits = true): { col: number } | { refusal: string } {
  const have = fileColumnsText(d);
  let col: number;
  if (matchBy === "position") {
    if (position < 0 || position >= d.labels.length) {
      return { refusal: `needs at least ${position + 1} columns (matched by position); this sheet has ${d.labels.length}: ${have}` };
    }
    col = position;
  } else {
    const at = d.labels.flatMap((l, k) => (norm(l) === norm(want.name) ? [k] : []));
    if (at.length === 0) return { refusal: `needs ${text(want)}; this sheet has ${have}` };
    if (at.length > 1) return { refusal: `has “${want.name}” ${at.length} times (columns ${at.map((k) => k + 1).join(", ")}): cannot tell which one is meant` };
    col = at[0]!;
  }
  const unit = (d.units[col] ?? "").trim();
  if (compareUnits && want.unit.trim() && unit && unit !== want.unit.trim()) return { refusal: `needs ${text(want)}; this sheet has ${text({ name: d.labels[col] ?? "", unit })}` };
  return { col };
}

/** Why `have` cannot stand for the X column `want` (another unit; in name mode also another name), or null. */
export function xRefusal(want: WantedColumn, have: WantedColumn, matchBy: MatchBy, compareUnits = true): string | null {
  const unitBad = compareUnits && want.unit.trim() && have.unit.trim() && want.unit.trim() !== have.unit.trim();
  const nameBad = matchBy === "name" && norm(want.name) !== norm(have.name);
  return unitBad || nameBad ? `needs X column ${text(want)}; this sheet has X column ${text(have)}` : null;
}

