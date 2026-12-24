// What a pasted block of text holds, before and after the parser reads it
// (store/pasteDataRun.ts): whether there is any number to import, and the
// one-column case, which the parser cannot take because it has no X.

import type { DataStruct } from "./types";

/** Point or comma decimal, optional exponent. */
const NUMBER = /^[+-]?(\d+([.,]\d*)?|[.,]\d+)([eE][+-]?\d+)?$/;

const lines = (text: string): string[] => text.split(/\r\n|\r|\n/).map((l) => l.trim()).filter(Boolean);

/** Whether any cell of the clipboard text reads as a number. */
export function hasNumericCell(text: string): boolean {
  return lines(text).some((l) => l.split(/[\t;|]|,?\s+|,/).concat(l.split(/[\t;|\s]+/)).some((c) => NUMBER.test(c)));
}

/** One column of numbers (with or without a header) rewritten with a 1-based
 *  "Row" column in front to serve as X; null for anything else. A comma in a
 *  headerless block stays with the parser: "1,5" per line may be two CSV
 *  columns, and only a one-word header says it is one. */
export function indexSingleColumn(text: string): string | null {
  const all = lines(text);
  if (!all.length) return null;
  const header = NUMBER.test(all[0]) ? null : all[0];
  const values = header === null ? all : all.slice(1);
  if (!values.length || (header !== null && /[\t;,|]/.test(header))) return null;
  if (!values.every((v) => NUMBER.test(v))) return null;
  if (header === null && values.some((v) => v.includes(","))) return null;
  return [`Row\t${header ?? "Value"}`, ...values.map((v, i) => `${i + 1}\t${v}`)].join("\n");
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
