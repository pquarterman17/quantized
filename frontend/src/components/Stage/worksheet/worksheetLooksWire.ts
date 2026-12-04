// The cell looks of an exported worksheet, laid out for io/table_looks.py (`.xlsx` only: CSV, TSV and PDF cannot carry
// them). The sidecar is sent as it is stored, in EXPORTED coordinates, so a coloured column is one record however many
// rows it has; the colours are `#rrggbb` (lib/cellLooks.ts owns the palette, Python holds none). Pure.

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
}

const wireOf = (look: Look): TableLookWire => {
  // Only the colours the user set: the readable ink on a fill is worked out AFTER the layers merge (io/table_looks.py `ink_for`).
  return { ...(look.fill ? { fill: LOOK_COLORS[look.fill] } : {}), ...(look.color ? { color: LOOK_COLORS[look.color] } : {}), ...(look.bold ? { bold: true } : {}), ...(look.italic ? { italic: true } : {}), ...(look.align ? { align: look.align } : {}) };
};

/** The looks of `ds` that land in the exported table, or undefined when there are none. `rows` are the exported SOURCE
 *  rows in order; the columns are the table's own (Disregard columns left out when asked). */
export function worksheetLooksWire(ds: Dataset, rows: readonly number[], skipDisregard = false): TableLooksWire | undefined {
  const map = looksOf(ds.data.metadata);
  if (!Object.keys(map).length) return undefined;
  const rowAt = new Map(rows.map((r, i) => [r, i]));
  const out: TableLooksWire = { cols: [], rows: [], cells: [] };
  for (const [src, look] of Object.entries(map[ROW_LOOKS] ?? {})) {
    const row = rowAt.get(Number(src));
    if (row !== undefined) out.rows.push({ row, look: wireOf(look) });
  }
  worksheetTableColumns(ds, skipDisregard).forEach((plan, col) => {
    if (plan.channel === undefined) return; // a text column carries no column or cell look
    for (const [key, look] of Object.entries(map[String(plan.channel)] ?? {})) {
      if (key === WHOLE) out.cols.push({ col, look: wireOf(look) });
      else if (rowAt.has(Number(key))) out.cells.push({ row: rowAt.get(Number(key)) as number, col, look: wireOf(look) });
    }
  });
  return out.cols.length || out.rows.length || out.cells.length ? out : undefined;
}
