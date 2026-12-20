// Which worksheet rows a Magnetometry tool FITS and which flags its output keeps.
//
// The tools write row-aligned outputs (every worksheet row in, every row out), so none of them can drop
// excluded or filtered-out rows from the OUTPUT. What differs is the FIT: Background reads only the rows the
// user left in (as every other tool does; "Use excluded/filtered rows" brings them back, as in Signal
// processing) and subtracts the result from every row. And an output keeps the source's row state, so a row
// the user excluded is still excluded one step later.

import { droppedRows, excludedSet, filteredOutSet } from "../../../lib/rowstate";
import type { Dataset } from "../../../lib/types";

/** Which rows a fit reads. A recorded result without the field (made before the option existed) read every row. */
export type MagFitRows = "analysis-view" | "all";

/** `fit_rows` for the points that survived the gap filter: `keep[i]` is the row of the worksheet point `i` came
 *  from (`rowIds` lists the worksheet row of each input row). `undefined` = every point (nothing left out, or the
 *  user asked for every row). */
export function fitRowFlags(ds: Dataset, rowIds: readonly number[], keep: readonly number[], rows: MagFitRows): boolean[] | undefined {
  if (rows === "all") return undefined;
  const dropped = droppedRows(ds);
  if (dropped.size === 0) return undefined;
  return keep.map((i) => !dropped.has(rowIds[i]));
}

/** What the fit was told, in words: "fitted on 99 of 100 rows (1 excluded row left out)". Empty when nothing was left out. */
export function fitRowsSentence(ds: Dataset, used: number, total: number): string {
  const excluded = excludedSet(ds).size, filtered = [...filteredOutSet(ds)].filter((r) => !excludedSet(ds).has(r)).length;
  if (used >= total || excluded + filtered === 0) return "";
  const part = (n: number, what: string) => `${n} ${what} row${n === 1 ? "" : "s"}`;
  const left = [excluded ? part(excluded, "excluded") : "", filtered ? part(filtered, "filtered-out") : ""].filter(Boolean).join(" and ");
  return `fitted on ${used} of ${total} rows (${left} left out)`;
}

/** The plotted columns' units with the ones the user DECLARED filled in where the column states none (a blank unit is
 *  never assumed; `fromMoment` / `fromField` stay `""` until a unit is declared). */
export function declaredUnits<T extends { fromMoment: string; fromField: string | null }>(src: T, moment: string, field: string): T {
  return { ...src, fromMoment: src.fromMoment || moment, fromField: src.fromField === "" ? field : src.fromField };
}
