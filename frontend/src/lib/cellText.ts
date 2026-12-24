// The text of a cell in a Text or a Text and numbers column (W13).
//
// A column has one of three TYPES (`columnProps[col].type`, absent = Number):
//   Number           every filled cell is a number;
//   Text             every filled cell is text (a digit string such as "007" stays text);
//   Text and numbers each cell keeps its own kind: what reads as a number is one, the rest is text.
//
// HOW IT IS STORED. A column stays a value channel, so selection, hide, freeze, width, rename, delete, copy and the
// row operations are the ones every column has. A text cell holds NaN in `data.values`, the blank every consumer
// already leaves out of plots, fits, statistics and formulas, and its text waits in the sidecar of lib/cellMask.ts
// (`CELL_MASK_KEY`, `{ [col]: [text, or "" where the cell holds none, one per row] }`), which a masked cell's number
// shares: the sidecar already rides the row slicer (sort, insert, delete, Extract, split, facet, merge: lib/rowSidecars.ts
// and row_sidecars.py), the column remap (lib/channelRemap.ts) and the save seal (lib/maskCheck.ts). A column that holds
// text cells and no type is read as Text and numbers, so the type survives a release that drops `type`.
//
// A TEXT CELL COUNTS ONLY WHILE ITS NUMBER IS STILL BLANK, as a mask does: a number written over it (a paste, a fill, a
// typed value, a recalculation) replaces it and ends the text.
//
// WHAT THE READERS SEE. Plots, fits, statistics and exports read a text cell as blank (`textCellCount` is how many were
// left out, shown in the sheet's footer and in the plot's status); a worksheet export and Copy write the text.

import { CELL_MASK_KEY, maskOf, withSidecar } from "./cellMask";
import { formatComplex, imagColumn, withEditComplex } from "./complexColumn";
import type { DataStruct, Dataset } from "./types";

export type ColumnType = "number" | "text" | "mixed" | "complex";

/** One text cell to write: `text` "" clears it (the cell is blank). */
export interface TextEdit {
  row: number;
  col: number;
  text: string;
}

/** The text of cell (`row`, `col`), or undefined when it holds none (or holds a number again). */
export function cellTextAt(data: Pick<DataStruct, "values" | "metadata">, row: number, col: number): string | undefined {
  const cells = (data.metadata?.[CELL_MASK_KEY] as Record<string, unknown> | undefined)?.[col];
  const v = Array.isArray(cells) ? cells[row] : undefined;
  if (typeof v !== "string" || v === "") return undefined;
  const n: number | null | undefined = data.values[row]?.[col];
  return n == null || Number.isNaN(n) ? v : undefined;
}

/** How many cells of column `col` hold text right now. */
export function textCellCount(data: Pick<DataStruct, "values" | "metadata">, col: number): number {
  const cells = (data.metadata?.[CELL_MASK_KEY] as Record<string, unknown> | undefined)?.[col];
  if (!Array.isArray(cells)) return 0;
  let n = 0;
  for (let r = 0; r < cells.length; r++) if (typeof cells[r] === "string" && cellTextAt(data, r, col) !== undefined) n += 1;
  return n;
}

/** The type of column `col`: the user's choice, else Text and numbers when it holds text cells, else Number. */
export function columnTypeOf(ds: Pick<Dataset, "data" | "columnProps">, col: number): ColumnType {
  const t = ds.columnProps?.[col]?.type;
  if (t === "text" || t === "mixed" || t === "complex") return t;
  return col >= 0 && textCellCount(ds.data, col) > 0 ? "mixed" : "number";
}

/** The text a cell copies and exports: its text, or a complex cell as `a + bi` at full precision; else undefined (a number or a blank). */
export function copiedText(ds: Pick<Dataset, "data" | "columnProps">, row: number, col: number): string | undefined {
  if (col < 0) return undefined;
  return cellTextAt(ds.data, row, col) ?? (ds.columnProps?.[col]?.type === "complex" ? formatComplex(ds.data.values[row]?.[col] ?? Number.NaN, imagColumn(ds.data, col)?.[row]) || undefined : undefined);
}

/** `data` with `edits` written: a non-empty text sets the cell blank and stores the text; "" removes the cell's text.
 *  Rows or columns outside the sheet are skipped (the caller counts them). The same object when nothing changes. */
export function withCellTexts(data: DataStruct, edits: readonly TextEdit[]): DataStruct {
  const side = maskOf(data.metadata);
  const values = data.values.slice();
  const copied = new Set<number>();
  let changed = false;
  for (const { row, col, text } of edits) {
    if (!Number.isInteger(row) || row < 0 || row >= values.length || !Number.isInteger(col) || col < 0 || col >= data.labels.length) continue;
    const had = cellTextAt({ values, metadata: { [CELL_MASK_KEY]: side } }, row, col);
    if (text === "" ? had === undefined : had === text && Number.isNaN(values[row][col])) continue;
    if (text !== "" && !Number.isNaN(values[row][col])) {
      if (!copied.has(row)) {
        values[row] = values[row].slice();
        copied.add(row);
      }
      values[row][col] = Number.NaN; // text takes the cell: a masked number there goes with it
    }
    const column = (side[String(col)] ??= []);
    while (column.length <= row) column.push("");
    column[row] = text;
    changed = true;
  }
  return changed ? withSidecar(data, side, values) : data;
}

/** `data` with the text of every cell in `cells` removed (a number or a blank was written there). */
export function withoutCellTexts(data: DataStruct, cells: readonly { row: number; col: number }[]): DataStruct {
  const side = data.metadata?.[CELL_MASK_KEY] as Record<string, unknown> | undefined;
  if (!side) return data;
  return withCellTexts(data, cells.filter((c) => Array.isArray(side[c.col])).map(({ row, col }) => ({ row, col, text: "" })));
}

/** The text half of a cell edit or paste: an edit with `text` writes it, any other write to a cell of the column ends the
 *  text that cell held (a number or a blank was written there). */
export function withEditTexts(data: DataStruct, edits: readonly { row: number; col: number; text?: string }[], props?: Dataset["columnProps"]): DataStruct {
  const complex = (c: number) => props?.[c]?.type === "complex";
  if (edits.some((e) => complex(e.col))) data = withEditComplex(data, edits.filter((e) => complex(e.col)));
  const cells = edits.filter((e) => e.col >= 0 && !complex(e.col));
  const withText = cells.flatMap((e) => (e.text === undefined ? [] : [{ row: e.row, col: e.col, text: e.text }]));
  return withoutCellTexts(withText.length ? withCellTexts(data, withText) : data, cells.filter((e) => e.text === undefined));
}

/** Text cells and missing-code cells per column, for the sheet's footer. */
export interface ColumnTally {
  text: number;
  code: number;
  textBy: Record<number, number>;
  codeBy: Record<number, number>;
}

export function columnTally(data: DataStruct, props: Dataset["columnProps"]): ColumnTally {
  const out: ColumnTally = { text: 0, code: 0, textBy: {}, codeBy: {} };
  const side = data.metadata?.[CELL_MASK_KEY] as Record<string, unknown> | undefined;
  if (!side) return out;
  const codes = (c: number) => (props?.[c]?.missing ?? []).filter((m): m is number => typeof m === "number");
  for (const [k, cells] of Object.entries(side)) {
    const c = Number(k);
    if (c < 0 || !Array.isArray(cells)) continue;
    const words = (props?.[c]?.missing ?? []).filter((m): m is string => typeof m === "string");
    const nums = codes(c);
    for (let r = 0; r < cells.length; r++) {
      const v = cells[r];
      if (typeof v === "string" && v !== "" && !words.includes(v) && cellTextAt(data, r, c) !== undefined) out.textBy[c] = (out.textBy[c] ?? 0) + 1;
      else if (typeof v === "number" && (nums.includes(v) || nums.includes(imagColumn(data, c)?.[r] as number)) && Number.isNaN(data.values[r]?.[c] ?? Number.NaN)) out.codeBy[c] = (out.codeBy[c] ?? 0) + 1;
    }
    out.text += out.textBy[c] ?? 0;
    out.code += out.codeBy[c] ?? 0;
  }
  return out;
}
