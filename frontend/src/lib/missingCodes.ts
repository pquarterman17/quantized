// A missing-value code per column (W22): a number such as -9999, or a word such as "NA", that the user declares means
// "no value" in that column (`columnProps[col].missing`, at most 8 codes). -9999 and -9999.0 are one code (a code is
// a number, compared as a number).
//
// ONE MASKED READ PATH, THE DATA ITSELF. A cell holding a numeric code is stored as NaN, the blank every consumer
// already leaves out (plots, fits, autoscale, statistics, formulas and their aggregates, every export that reads the
// numbers), and its number waits in the masked-cell sidecar of lib/cellMask.ts, which already rides every row operation,
// the column remap and the save seal. Removing the code puts the number back, bit for bit. No reader checks the code,
// and no copy of the data is made: the cost is ONE pass over the column when the code is set, removed, or a write
// might have put the code in (store/missingSweep.ts). A masked cell whose number is one of the column's codes is a
// CODE cell (greyed, showing the code); any other masked cell is the user's own mask (struck).
//
// Word codes ("NA") apply to the cells of Text and Text and numbers columns, and to text read as numbers (Text >
// Number reads them as missing and does not list them as lost).

import { CELL_MASK_KEY, maskOf, maskedValue, withSidecar } from "./cellMask";
import { imagColumn } from "./complexColumn";
import type { ColumnProps } from "./columnProps";
import { readNumberText } from "./columnTypeConvert";
import type { DataStruct, Dataset } from "./types";

export const MAX_MISSING_CODES = 8;

export type MissingCode = number | string;

/** The codes of column `col`: numbers, and words. */
export function codesOf(props: Record<number, ColumnProps> | undefined, col: number): { numbers: number[]; words: string[] } {
  const all = props?.[col]?.missing ?? [];
  return { numbers: all.filter((c): c is number => typeof c === "number"), words: all.filter((c): c is string => typeof c === "string") };
}

export const missingTextCodes = (ds: Pick<Dataset, "columnProps">, col: number): string[] => codesOf(ds.columnProps, col).words;

/** The entries of the code field. `;` and a new line always separate. A comma separates when the piece is not one
 *  number as a whole ("99, 999" with its space, "-9999,NA"); "99,999" is ONE number with a thousands comma, 99999,
 *  never the two codes 99 and 999 (the dialog shows back what was read). */
export function listEntries(text: string): string[] {
  return text.split(/[;\n]/).flatMap((piece) => {
    const whole = piece.trim();
    const parts = readNumberText(whole).kind === "number" ? [whole] : whole.split(",");
    return parts.map((t) => t.trim()).filter((t) => t !== "");
  });
}

/** What the field was read as, for the line under it: numbers as the numbers they are, words in quotes. */
export const describeCodes = (codes: readonly MissingCode[]): string =>
  codes.map((c) => (typeof c === "number" ? String(c) : `"${c}"`)).join(", ");

/** Read the text a user typed in the code field ("-9999, NA") as codes: a number is a number whatever its spelling
 *  ("-9999.0" is -9999), anything else is a word. `error` names an entry that cannot be used. */
export function parseCodes(text: string): { codes: MissingCode[]; error?: string } {
  const codes: MissingCode[] = [];
  for (const raw of listEntries(text)) {
    const r = readNumberText(raw);
    const code: MissingCode = r.kind === "number" ? r.value : raw;
    if (typeof code === "string" && (code.length > 32 || /^[+-]?(nan|inf|infinity)$/i.test(code))) return { codes, error: `"${raw}" cannot be a code` };
    if (!codes.includes(code)) codes.push(code);
  }
  return codes.length > MAX_MISSING_CODES ? { codes: codes.slice(0, MAX_MISSING_CODES), error: `at most ${MAX_MISSING_CODES} codes per column` } : { codes };
}

/** Is the masked cell at (`row`, `col`) a code cell: its hidden number is one of the column's codes. */
export function isCodeCell(ds: Pick<Dataset, "data" | "columnProps">, row: number, col: number): boolean {
  const v = maskedValue(ds.data, row, col);
  if (v === undefined) return false;
  const { numbers } = codesOf(ds.columnProps, col);
  return numbers.includes(v) || numbers.includes(imagColumn(ds.data, col)?.[row] as number); // a code in either part of a complex cell makes the whole cell missing
}

/** `data` with every finite cell of column `col` equal to one of `numbers` stored as missing (NaN, number in the sidecar).
 *  The same object when no cell matches. */
export function applyCodes(data: DataStruct, col: number, numbers: readonly number[]): DataStruct {
  if (numbers.length === 0) return data;
  let side: ReturnType<typeof maskOf> | null = null;
  let values: number[][] | null = null;
  const rows = data.values;
  const im = imagColumn(data, col); // a complex column: the code may stand in the imaginary part, and the cell is missing as a whole
  for (let r = 0; r < rows.length; r++) {
    const v = rows[r][col];
    if (!(Number.isFinite(v) && (numbers.includes(v) || numbers.includes(im?.[r] as number)))) continue;
    side ??= maskOf(data.metadata);
    values ??= rows.slice();
    const column = (side[String(col)] ??= []);
    while (column.length <= r) column.push("");
    column[r] = v;
    values[r] = rows[r].slice();
    values[r][col] = Number.NaN;
  }
  return side && values ? withSidecar(data, side, values) : data;
}

/** `data` with the cells masked as one of `numbers` in column `col` given their numbers back. */
export function releaseCodes(data: DataStruct, col: number, numbers: readonly number[]): DataStruct {
  const cells = (data.metadata?.[CELL_MASK_KEY] as Record<string, unknown> | undefined)?.[col];
  if (!Array.isArray(cells) || numbers.length === 0) return data;
  const side = maskOf(data.metadata);
  const imag = imagColumn(data, col);
  const values = data.values.slice();
  let any = false;
  for (let r = 0; r < cells.length; r++) {
    const v = maskedValue(data, r, col);
    if (v === undefined || !(numbers.includes(v) || numbers.includes(imag?.[r] as number))) continue;
    values[r] = values[r].slice();
    values[r][col] = v;
    side[String(col)][r] = "";
    any = true;
  }
  return any ? withSidecar(data, side, values) : data;
}

/** How many cells of column `col` are missing by a code right now (the sheet's footer and the dialog say so). */
export function codeCellCount(ds: Pick<Dataset, "data" | "columnProps">, col: number): number {
  const { numbers } = codesOf(ds.columnProps, col);
  const cells = (ds.data.metadata?.[CELL_MASK_KEY] as Record<string, unknown> | undefined)?.[col];
  if (!Array.isArray(cells) || numbers.length === 0) return 0;
  let n = 0;
  for (let r = 0; r < cells.length; r++) if (typeof cells[r] === "number" && isCodeCell(ds, r, col)) n += 1;
  return n;
}

/** `ds.data` with every column's numeric codes applied; the SAME object when nothing changes (the sweep relies on it). */
export function sweepData(ds: Pick<Dataset, "data" | "columnProps">): DataStruct {
  let data = ds.data;
  for (const k of Object.keys(ds.columnProps ?? {})) {
    const col = Number(k);
    if (col >= 0 && col < data.labels.length) data = applyCodes(data, col, codesOf(ds.columnProps, col).numbers);
  }
  return data;
}

/** The Import Wizard's code field: `text` ("-9999, NA") applied to every value column of a freshly imported `data`.
 *  Returns the data with the cells missing and the columns' props (the codes are saved with the sheet), or the data
 *  unchanged with `error` when the field cannot be read. The importer already reads a word such as NA as a blank cell. */
export function applyImportCodes(data: DataStruct, text: string): { data: DataStruct; columnProps?: Record<number, ColumnProps>; missing: number; error?: string } {
  const { codes, error } = parseCodes(text);
  if (error) return { data, missing: 0, error };
  if (codes.length === 0) return { data, missing: 0 };
  const numbers = codes.filter((c): c is number => typeof c === "number");
  let out = data;
  const columnProps: Record<number, ColumnProps> = {};
  for (let c = 0; c < data.labels.length; c++) {
    out = applyCodes(out, c, numbers);
    columnProps[c] = { missing: [...codes] };
  }
  let missing = 0;
  for (const row of out.values) for (const v of row) if (Number.isNaN(v)) missing += 1;
  return { data: out, columnProps, missing: missing - data.values.reduce((n, row) => n + row.filter(Number.isNaN).length, 0) };
}
