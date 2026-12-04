// Masked cells (W25, Origin's Mask Cells): a cell the user leaves out of analysis without deleting it.
//
// HOW IT IS STORED. A masked cell holds NaN in `data.values`, the blank every consumer already leaves out, and
// its real number waits in the private row-indexed sidecar `CELL_MASK_KEY`, `{ [col]: [number, or "" where the
// cell is not masked, one per row] }` (`col` a value channel index, the array indexed by SOURCE row; trailing
// blanks are not stored). Because the data cell itself is blank:
//   - plots, fits, statistics, formula aggregates, figure exports and every export that reads the numbers
//     already leave the cell out, in ITS column only (the row's other columns are untouched), and a consumer
//     added later does so with no call site of its own;
//   - a release that does not know the sidecar shows a blank cell: the mask drops safely, never a number the
//     user left out (v0.46.0 reads the file, shows the blank, and keeps the sidecar key in the metadata).
// The places that must show or write the real number read it back through `maskedValue`: the worksheet grid,
// Copy, and worksheet export (`worksheetTable.fileCell`).
//
// The sidecar is one of `ROW_INDEXED_SIDECARS`, so sort, insert, delete, Extract, split, facet, merge and the
// exclusion prune carry it with the rows through the one generic slicer (`sliceRowSidecars`, and its twin
// `row_sidecars.py` for the backend operations); columns follow `remapDatasetChannels`, as cell notes do.
//
// A MASK COUNTS ONLY WHILE ITS CELL IS STILL BLANK. A paste, a typed value, Fill or a recalculation that writes
// a number over a masked cell replaces it and ends its mask: the stale sidecar entry is ignored and dropped at
// the next change, never drawn, so a shown value is never one the cell no longer holds.
//
// Imported Origin masks (`origin_masked_cells`) are NOT converted here: they stay what the importer made them
// (drawn on the page, B-38), because the worksheet and the page cannot both agree with Origin until the importer
// writes this sidecar, which is a decoder change.

import type { DataStruct } from "./types";

/** The private metadata key of the sidecar. The same string is listed in `ROW_INDEXED_SIDECARS` (lib/rowSidecars.ts and
 *  row_sidecars.py; a test pins both lists equal), which is what carries it with the rows. Keyed by channel INDEX, so a
 *  column change remaps it (`lib/channelRemap.ts`). NOT gated: an older release shows the blank cell, which is what a mask means. */
export const CELL_MASK_KEY = "__quantized_masked_cells";

/** `{ [col]: [number | "" per row] }` as stored (JSON object keys are strings). */
export type CellMask = Record<string, (number | "")[]>;

/** Masked cells per sheet. Past it the mask is refused with a reason (the sidecar travels in every save). */
export const MAX_MASKED_CELLS = 50_000;

/** The sidecar read defensively: a column that is not an array is no mask; an entry that is not a finite number is blank. */
export function maskOf(metadata: Record<string, unknown> | undefined): CellMask {
  const raw = metadata?.[CELL_MASK_KEY];
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return {};
  const out: CellMask = {};
  for (const [col, cells] of Object.entries(raw)) {
    if (Array.isArray(cells)) out[col] = cells.map((v) => (typeof v === "number" && Number.isFinite(v) ? v : ""));
  }
  return out;
}

/** The number a masked cell hides, or undefined when the cell is not masked (no entry, or the cell holds a number again). */
export function maskedValue(data: Pick<DataStruct, "values" | "metadata">, row: number, col: number): number | undefined {
  const cells = (data.metadata?.[CELL_MASK_KEY] as Record<string, unknown> | undefined)?.[col];
  const v = Array.isArray(cells) ? cells[row] : undefined;
  if (typeof v !== "number" || !Number.isFinite(v)) return undefined;
  const cell = data.values[row]?.[col];
  return cell === undefined || Number.isNaN(cell) ? v : undefined;
}

/** Every masked cell of `data` (stale entries, whose cell holds a number again, are not counted). */
export function allMasked(data: Pick<DataStruct, "values" | "metadata">): MaskCell[] {
  const out: MaskCell[] = [];
  for (const [col, cells] of Object.entries(maskOf(data.metadata))) {
    cells.forEach((v, row) => {
      if (v !== "" && maskedValue(data, row, Number(col)) !== undefined) out.push({ row, col: Number(col) });
    });
  }
  return out;
}

/** How many cells are masked right now. */
export const maskedCount = (data: Pick<DataStruct, "values" | "metadata">): number => allMasked(data).length;

export interface MaskResult {
  data: DataStruct;
  /** Cells that changed state. */
  changed: number;
  /** Why some cells were left alone (the first reason). */
  refused?: string;
}

export interface MaskCell {
  row: number;
  col: number;
}

/** `data` with `cells` masked (`mask` true) or unmasked. `baseCols`: the columns before the computed ones; a
 *  computed column's cells are recalculated from their formula, so they cannot be masked (mask the source). */
export function withMask(data: DataStruct, cells: readonly MaskCell[], mask: boolean, baseCols: number): MaskResult {
  const side = maskOf(data.metadata);
  const values = data.values.slice();
  const copied = new Set<number>();
  let count = maskedCount(data);
  let changed = 0;
  let refused: string | undefined;
  const put = (row: number, col: number, v: number) => {
    if (!copied.has(row)) {
      values[row] = values[row].slice();
      copied.add(row);
    }
    values[row][col] = v;
  };
  const view = () => ({ values, metadata: { [CELL_MASK_KEY]: side } });
  for (const { row, col } of cells) {
    if (!Number.isInteger(row) || row < 0 || row >= values.length || !Number.isInteger(col) || col < 0 || col >= data.labels.length) {
      refused ??= col < 0 ? "the X column cannot be masked" : "that cell is outside the sheet";
      continue;
    }
    if (col >= baseCols) {
      refused ??= "a computed column's cells follow its formula: mask the source cells instead";
      continue;
    }
    const hidden = maskedValue(view(), row, col);
    if (mask) {
      const v = values[row][col];
      if (hidden !== undefined || !Number.isFinite(v)) continue; // already masked, or blank: nothing to hide
      if (count >= MAX_MASKED_CELLS) {
        refused ??= `a worksheet masks at most ${MAX_MASKED_CELLS.toLocaleString()} cells`;
        continue;
      }
      const column = (side[String(col)] ??= []);
      while (column.length <= row) column.push("");
      column[row] = v;
      put(row, col, Number.NaN);
      count += 1;
      changed += 1;
    } else if (hidden !== undefined) {
      put(row, col, hidden);
      side[String(col)][row] = "";
      count -= 1;
      changed += 1;
    }
  }
  if (changed === 0) return { data, changed, refused };
  // Entries whose cell holds a number again are stale; trailing blanks are not stored; an emptied column goes.
  const live: CellMask = {};
  for (const [col, column] of Object.entries(side)) {
    const kept = column.map((v, row) => (v !== "" && Number.isNaN(values[row]?.[Number(col)] ?? Number.NaN) ? v : ""));
    while (kept.length && kept[kept.length - 1] === "") kept.pop();
    if (kept.length) live[col] = kept;
  }
  const metadata = { ...data.metadata };
  if (Object.keys(live).length) metadata[CELL_MASK_KEY] = live;
  else delete metadata[CELL_MASK_KEY];
  return { data: { ...data, values, metadata }, changed, refused };
}

/** `data` as a FILE should carry it: every masked cell holds its number again and the sidecar is gone. A mask is a
 *  statement about analysis, not about the measurement, so an export writes the number, as it does for an excluded
 *  row (an excluded row is exported too). The same object when nothing is masked. */
export function unmaskedForExport(data: DataStruct): DataStruct {
  const cells = allMasked(data);
  return cells.length === 0 ? data : withMask(data, cells, false, data.labels.length).data;
}
