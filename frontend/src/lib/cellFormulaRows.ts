// What a row operation does to cell formulas (lib/cellFormulaRefs.ts), the lazy half of `sliceRowSidecars`. The formulas travel
// with their rows and every same-sheet reference follows the row it points at:
//   insert / delete / extract  rows keep their order; a range stretches over rows inserted inside it and shrinks over rows
//                              deleted from it; a reference to a deleted row, or to a row an extract left out, is `#REF!`.
//   sort / move                a reference to a row follows that row (a formula that reads its own row keeps reading it).
//                              A range keeps its meaning only when the reordering permutes it within itself; any other
//                              sort is REFUSED (`cellOrderRefusal`) rather than change results silently.
// A reference qualified with a worksheet name (`Sheet2!A3`) is never rewritten by an operation on THIS sheet.

import { type CellFormulas, REF_ERROR, rewriteCols, rewriteRows, withCellFormulas } from "./cellFormulaRefs";
import { type ColumnShift, remapChannel, remapKeyedRecord } from "./channelRemap";
import { sheetsReadBy } from "./cellFormulaRun";
import { CELL_FORMULAS_KEY } from "./rowSidecars";
import type { Dataset } from "./types";

interface RowMap {
  next: number[]; // new row of an old row, -1 when gone or duplicated
  at: Map<number, number[]>; // new rows holding an old row
  moved: boolean;
}

function rowMap(rowIndexes: readonly number[]): RowMap {
  const top = rowIndexes.reduce((m, r) => Math.max(m, r), -1) + 1;
  const next = new Array<number>(top).fill(-1);
  const count = new Array<number>(top).fill(0);
  const at = new Map<number, number[]>();
  let moved = false;
  let prev = -1;
  rowIndexes.forEach((old, i) => {
    if (old < 0) return;
    count[old]++;
    next[old] = i;
    if (old <= prev) moved = true;
    prev = old;
    at.set(old, [...(at.get(old) ?? []), i]);
  });
  count.forEach((k, old) => k > 1 && (next[old] = -1));
  return { next, at, moved };
}

/** The sidecar for the kept rows `rowIndexes` (new row i = old row rowIndexes[i]); undefined when no formula is left. */
export function rewriteCellRows(raw: unknown, rowIndexes: readonly number[]): CellFormulas | undefined {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return undefined;
  const m = rowMap(rowIndexes);
  const out: CellFormulas = {};
  for (const [col, rows] of Object.entries(raw)) {
    if (!rows || typeof rows !== "object") continue;
    for (const [row, text] of Object.entries(rows as Record<string, unknown>)) {
      if (typeof text !== "string") continue;
      for (const i of m.at.get(Number(row)) ?? []) (out[col] ??= {})[String(i)] = rewriteRows(text, m.next, m.moved);
    }
  }
  return Object.keys(out).length ? out : undefined;
}

/** Why changing the rows of `ds` (`order`: new row i = old row order[i]; omit for an insert or delete, which keep every row's order) is refused, or null.
 *  The sheet's own formulas must keep their meaning (a range the order splits, a reference to a row that is not there); another worksheet that reads
 *  this one by address would read other rows afterwards, so it is named instead of changed silently. */
export function cellOrderRefusal(ds: Dataset, datasets: readonly Dataset[], order?: readonly number[]): string | null {
  const readers = datasets.filter((d) => d.id !== ds.id && sheetsReadBy(d).includes(ds.name));
  if (readers.length) return `"${readers.map((d) => d.name).join('", "')}" reads "${ds.name}" through cell formulas, by cell address; changing the order or the number of its rows would make it read other rows. Remove those formulas first.`;
  const raw = ds.data.metadata?.[CELL_FORMULAS_KEY] as CellFormulas | undefined;
  if (!raw || !order) return null;
  const m = rowMap(order);
  for (const [col, rows] of Object.entries(raw))
    for (const [row, text] of Object.entries(rows)) {
      if (!text.includes(REF_ERROR) && rewriteRows(text, m.next, true).includes(REF_ERROR))
        return `${ds.data.labels[Number(col)]} row ${Number(row) + 1} reads ${text.slice(1)}, and this order would change which rows that covers — remove or move the formula first`;
    }
  return null;
}

/** `metadata` with its cell-formula sidecar (when it has one) for the kept rows `rowIndexes`: the slicer's hook (lib/rowSidecars.ts). */
export function rewriteCellRowsOf(metadata: Record<string, unknown>, rowIndexes: readonly number[]): Record<string, unknown> {
  if (!(CELL_FORMULAS_KEY in metadata)) return metadata;
  const { [CELL_FORMULAS_KEY]: raw, ...rest } = metadata;
  const kept = rewriteCellRows(raw, rowIndexes);
  return kept ? { ...rest, [CELL_FORMULAS_KEY]: kept } : rest;
}

/** `d`'s cell formulas after a column was removed, inserted or moved: their keys follow the columns (`remapKeyedRecord`; the
 *  eager `remapDatasetChannels` does not know this sidecar) and their references are re-lettered; a reference to a removed column is `#REF!`. */
export function relabelCells(d: Dataset, shift: ColumnShift): Dataset {
  const raw = d.data.metadata?.[CELL_FORMULAS_KEY] as CellFormulas | undefined;
  if (!raw) return d;
  const moved = remapKeyedRecord(raw as Record<number, Record<string, string>>, shift) ?? {};
  const out: CellFormulas = {};
  for (const [col, rows] of Object.entries(moved)) for (const [row, text] of Object.entries(rows)) (out[col] ??= {})[row] = rewriteCols(text, (c) => remapChannel(c, shift));
  const { [CELL_FORMULAS_KEY]: _old, ...rest } = d.data.metadata;
  const any = Object.keys(out).length > 0;
  return { ...d, colFormulas: any ? (d.colFormulas ?? {}) : d.colFormulas, data: { ...d.data, metadata: any ? { ...rest, [CELL_FORMULAS_KEY]: out } : rest } }; // the marker: `remapKeyedRecord` collapses an empty record
}
/** `d` without the cell formulas (and cell errors) of `cells`: a value was written there. The same object when none held one. */
export function dropCells(d: Dataset, cells: readonly { row: number; col: number }[]): Dataset {
  const raw = d.data.metadata?.[CELL_FORMULAS_KEY] as CellFormulas | undefined;
  const hit = cells.filter((c) => raw?.[String(c.col)]?.[String(c.row)] !== undefined);
  if (!hit.length) return d;
  const next = withCellFormulas(raw, hit.map((c) => ({ ...c, text: null })));
  const { [CELL_FORMULAS_KEY]: _gone, ...rest } = d.data.metadata;
  const errors = Object.fromEntries(Object.entries(d.cellFormulaErrors ?? {}).filter(([k]) => !hit.some((c) => k === `${c.col}:${c.row}`)));
  return { ...d, colFormulas: next || Object.keys(d.colFormulas ?? {}).length ? d.colFormulas : undefined, data: { ...d.data, metadata: next ? { ...rest, [CELL_FORMULAS_KEY]: next } : rest }, cellFormulaErrors: Object.keys(errors).length ? errors : undefined };
}
