// The worksheet's cell-mask operations (W25) over the selected cell block, kept out of useWorksheetBlockOps.ts.
// Pure counting + calls into store/cellMask.ts; the whole worksheet is a lazy chunk, so none of it is startup code.

import { allMasked, maskedValue } from "../../../lib/cellMask";
import { isCodeCell } from "../../../lib/missingCodes";
import { setCellsMasked } from "../../../store/cellMask"; // a named import: a namespace import grows the eager runtime chunk
import type { Dataset } from "../../../lib/types";

export interface MaskOps {
  /** Of the selected block's value cells: how many hold a number (can be masked) and how many are masked. */
  blockMask: () => { maskable: number; masked: number };
  /** Mask (true) or unmask (false) the selected block. */
  maskBlock: (mask: boolean) => void;
  /** Every masked cell of the sheet. */
  sheetMasked: number;
  unmaskAll: () => void;
}


/** The mask operations for `rows` x `cols` (source rows, value columns; X and computed columns are skipped). */
export function maskOps(ds: Dataset | undefined, rows: readonly number[], cols: readonly number[]): MaskOps {
  const base = ds ? ds.data.labels.length - (ds.formulas?.length ?? 0) : 0;
  const usable = cols.filter((c) => c >= 0 && c < base);
  return {
    blockMask: () => {
      let maskable = 0;
      let masked = 0;
      if (ds) {
        for (const r of rows) {
          for (const c of usable) {
            if (isCodeCell(ds, r, c)) continue; // missing by the column's code: the Missing-value code dialog owns it
            if (maskedValue(ds.data, r, c) !== undefined) masked += 1;
            else if (Number.isFinite(ds.data.values[r]?.[c])) maskable += 1;
          }
        }
      }
      return { maskable, masked };
    },
    maskBlock: (mask) => {
      if (!ds) return;
      const cells = rows.flatMap((row) => usable.map((col) => ({ row, col })));
      setCellsMasked(ds.id, cells, mask);
    },
    sheetMasked: ds ? allMasked(ds.data).filter((m) => !isCodeCell(ds, m.row, m.col)).length : 0,
    unmaskAll: () => {
      if (ds) setCellsMasked(ds.id, allMasked(ds.data).filter((m) => !isCodeCell(ds, m.row, m.col)), false);
    },
  };
}
