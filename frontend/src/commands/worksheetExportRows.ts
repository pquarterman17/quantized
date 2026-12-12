// Which rows a worksheet export writes, and what the dialog says about it. A worksheet row filter hides rows
// from the view; fits and statistics read only the rows it keeps, but an export wrote ALL of them without saying
// so (160 rows in the CSV, a fit report over 123). This states the scope per sheet and offers "Leave out
// filtered rows". The mask is lib/rowstate's own (`filteredOutSet`, what the worksheet and Curve fit use),
// never a second implementation. Lazy with the export command.

import type { StoreGet } from "../lib/exportActive";
import { droppedRows, filteredOutSet } from "../lib/rowstate";
import type { Dataset } from "../lib/types";
import { textColumnRowCount, worksheetTextColumns } from "../components/Stage/worksheet/textColumns";

/** Every source row of the sheet, numbers and text columns alike. */
export function allRows(ds: Dataset): number[] {
  const n = Math.max(ds.data.time.length, textColumnRowCount(worksheetTextColumns(ds.data, ds.pending)));
  return Array.from({ length: n }, (_, i) => i);
}

export interface RowScope {
  id: string;
  total: number;
  /** Rows the sheet's filter hides. */
  hidden: number;
  /** Rows fits and statistics use (filter and manual exclusions both applied). */
  used: number;
}

/** The scope of each picked sheet that has a filter hiding rows; sheets without one are absent. */
export async function rowScopes(s: StoreGet, ids: string[]): Promise<Map<string, RowScope>> {
  const out = new Map<string, RowScope>();
  for (const id of ids) {
    const listed = s().datasets.find((d) => d.id === id);
    if (!listed?.filter?.length) continue; // no filter: nothing to say (and no data to resolve)
    const ds = (await s().resolveDataset(id).catch(() => undefined)) ?? listed;
    const hidden = filteredOutSet(ds).size;
    if (hidden === 0) continue;
    const total = allRows(ds).length;
    out.set(id, { id, total, hidden, used: total - droppedRows(ds).size });
  }
  return out;
}

/** The dialog's lines on row scope: "name": 160 rows; a filter hides 37 (fits use 123). "" when no sheet is filtered. */
export function rowScopeLines(scopes: Map<string, RowScope>, names: Map<string, string>, several: boolean): string {
  const lines = [...scopes.values()].map((c) => `${several ? `"${names.get(c.id) ?? c.id}": ` : ""}${c.total} rows; a filter hides ${c.hidden} (fits use ${c.used}).`);
  return lines.length ? `\n${lines.join("\n")}` : "";
}

/** `rows` without the sheet's filtered-out rows, and how many that removed. */
export function withoutFiltered(ds: Dataset, rows: number[]): { rows: number[]; left: number } {
  const drop = filteredOutSet(ds);
  if (drop.size === 0) return { rows, left: 0 };
  const kept = rows.filter((r) => !drop.has(r));
  return { rows: kept, left: rows.length - kept.length };
}
