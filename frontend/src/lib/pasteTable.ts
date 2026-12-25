// What a pasted block of text holds, before and after the parser reads it
// (store/pasteDataRun.ts): whether there is any number to import, and the
// one-column case, which the parser cannot take because it has no X.

import type { DataStruct } from "./types";

/** Point or comma decimal, optional exponent (E, or Fortran's D). */
const NUMBER = /^[+-]?(\d+([.,]\d*)?|[.,]\d+)([eEdD][+-]?\d+)?$/;

const unquoted = (cell: string): string => cell.replace(/^"(.*)"$/, "$1").trim();

/** Whether the clipboard text could hold a number. Deliberately loose (quoted
 *  cells, "5%", "(1)" and "nan" are the parser's to read): only text with no
 *  digit at all is refused unparsed; the rest is judged by `hasNoNumbers`. */
export function hasNumericCell(text: string): boolean {
  return /\d|\b(nan|inf)\b/i.test(text);
}

/** Whether a one-column block starts with a name rather than a number. */
export function hasHeaderWord(text: string): boolean {
  const first = text.split(/\r\n|\r|\n/).map((l) => l.trim()).find((l) => l !== "");
  return first !== undefined && !NUMBER.test(unquoted(first));
}

/** One column of numbers (with or without a header) rewritten with a "Row"
 *  column in front to serve as X; null for anything else. Row is the line's
 *  place in the pasted block, so a gap in the column stays a gap. A comma in a
 *  headerless block stays with the parser: "1,5" per line may be two CSV
 *  columns, and only a one-word header says it is one. */
export function indexSingleColumn(text: string): string | null {
  const all = text.split(/\r\n|\r|\n/).map((l) => l.trim());
  while (all.length && !all[0]) all.shift();
  if (!all.length) return null;
  const header = NUMBER.test(unquoted(all[0])) ? null : all[0];
  const rows = (header === null ? all : all.slice(1)).map((l, i) => [i + 1, unquoted(l)] as const).filter(([, v]) => v !== "");
  if (!rows.length || (header !== null && /[\t;,|]/.test(header))) return null;
  if (!rows.every(([, v]) => NUMBER.test(v))) return null;
  if (header === null && rows.some(([, v]) => v.includes(","))) return null;
  return [`Row\t${header ?? "Value"}`, ...rows.map(([row, v]) => `${row}\t${v}`)].join("\n");
}

/** Whether the parsed table holds no number at all (prose read as columns). */
export function hasNoNumbers(data: DataStruct): boolean {
  return !data.time.some((v) => Number.isFinite(v)) && !data.values.some((row) => row.some((v) => Number.isFinite(v)));
}

/** Columns as the user pasted them: X, the Y columns and any text columns. */
export function pastedColumns(data: DataStruct, indexed: boolean): number {
  const text = data.metadata.text_columns;
  return data.labels.length + (indexed ? 0 : 1) + (text && typeof text === "object" ? Object.keys(text).length : 0);
}
