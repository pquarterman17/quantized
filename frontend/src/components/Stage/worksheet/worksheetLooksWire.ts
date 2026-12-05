// The cell looks of an exported worksheet, laid out for io/table_looks.py (`.xlsx` only: CSV, TSV and PDF cannot carry
// them). The sidecar is sent as it is stored, in EXPORTED coordinates, so a coloured column is one record however many
// rows it has; the colours are `#rrggbb` (lib/cellLooks.ts owns the palette, Python holds none). Pure.

import { blocksOf, mergesOf } from "../../../lib/cellMerges";
import { LOOK_COLORS, type Look, ROW_LOOKS, WHOLE, looksOf } from "../../../lib/cellLooks";
import type { Dataset } from "../../../lib/types";
import { worksheetTableColumns } from "./worksheetTable";

/** One look on the wire (routes/export_table.py `TableLook`). */
export interface TableLookWire {
  fill?: string;
  color?: string;
  bold?: boolean;
  italic?: boolean;
  align?: "left" | "center" | "right";
}

export interface TableLooksWire {
  cols: { col: number; look: TableLookWire }[];
  rows: { row: number; look: TableLookWire }[];
  cells: { row: number; col: number; look: TableLookWire }[];
  /** Merged blocks as `[first row, first col, last row, last col]` in exported data coordinates (`.xlsx` merges them). */
  merges?: [number, number, number, number][];
}

const wireOf = (look: Look): TableLookWire => {
  // Only the colours the user set: the readable ink on a fill is worked out AFTER the layers merge (io/table_looks.py `ink_for`).
  return { ...(look.fill ? { fill: LOOK_COLORS[look.fill] } : {}), ...(look.color ? { color: LOOK_COLORS[look.color] } : {}), ...(look.bold ? { bold: true } : {}), ...(look.italic ? { italic: true } : {}), ...(look.align ? { align: look.align } : {}) };
};

/** The looks of `ds` that land in the exported table, or undefined when there are none. `rows` are the exported SOURCE
 *  rows in order; the columns are the table's own (Disregard columns left out when asked). */
export interface LooksWireOptions {
  /** Write the merged blocks as Excel merged ranges: Excel keeps only the first cell's value of each. Off by default. */
  merges?: boolean;
}

export function worksheetLooksWire(ds: Dataset, rows: readonly number[], skipDisregard = false, opts: LooksWireOptions = {}): TableLooksWire | undefined {
  const map = looksOf(ds.data.metadata);
  const merged = opts.merges ? blocksOf(mergesOf(ds.data.metadata)).filter((b) => b.whole) : [];
  if (!Object.keys(map).length && !merged.length) return undefined;
  const rowAt = new Map(rows.map((r, i) => [r, i]));
  const out: TableLooksWire = { cols: [], rows: [], cells: [] };
  const merges: [number, number, number, number][] = [];
  for (const [src, look] of Object.entries(map[ROW_LOOKS] ?? {})) {
    const row = rowAt.get(Number(src));
    if (row !== undefined) out.rows.push({ row, look: wireOf(look) });
  }
  const plans = worksheetTableColumns(ds, skipDisregard);
  const colAt = new Map(plans.flatMap((plan, col) => (plan.channel === undefined ? [] : [[plan.channel, col] as const])));
  for (const b of merged) {
    // A block is exported only when its rows and columns stand next to each other in the table, as the grid draws only such a block.
    const r0 = rowAt.get(b.r0);
    const c0 = colAt.get(b.c0);
    const r1 = rowAt.get(b.r1);
    const c1 = colAt.get(b.c1);
    if (r0 === undefined || c0 === undefined || r1 === undefined || c1 === undefined || r1 - r0 !== b.r1 - b.r0 || c1 - c0 !== b.c1 - b.c0) continue;
    if (Array.from({ length: b.r1 - b.r0 + 1 }, (_, i) => rowAt.get(b.r0 + i)).some((r, i) => r !== r0 + i)) continue;
    merges.push([r0, c0, r1, c1]);
  }
  plans.forEach((plan, col) => {
    if (plan.channel === undefined) return; // a text column carries no column or cell look
    for (const [key, look] of Object.entries(map[String(plan.channel)] ?? {})) {
      if (key === WHOLE) out.cols.push({ col, look: wireOf(look) });
      else if (rowAt.has(Number(key))) out.cells.push({ row: rowAt.get(Number(key)) as number, col, look: wireOf(look) });
    }
  });
  if (merges.length) out.merges = merges; // absent when there are none: a sheet without merges sends what it always sent
  return out.cols.length || out.rows.length || out.cells.length || merges.length ? out : undefined;
}
