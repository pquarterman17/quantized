// The worksheet's cell-mask operations (W25) over the selected cell block, kept out of useWorksheetBlockOps.ts.
// Pure counting + a lazy call into store/cellMask.ts, so the mask code is not startup code.

import { maskedCount, maskedValue } from "../../../lib/cellMask";
import { onLoadFailure, runLazy } from "../../../lib/runLazy";
import * as maskStore from "../../../store/cellMask";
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

const lazyStore = () => runLazy("Loading masks…", () => Promise.resolve(maskStore)); // already in the worksheet chunk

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
      void lazyStore().then((m) => m.setCellsMasked(ds.id, cells, mask), onLoadFailure);
    },
    sheetMasked: ds ? maskedCount(ds.data) : 0,
    unmaskAll: () => {
      if (ds) void lazyStore().then((m) => m.unmaskAllCells(ds.id), onLoadFailure);
    },
  };
}
