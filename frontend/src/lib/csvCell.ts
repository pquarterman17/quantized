// CSV formula-injection guard (OWASP), the client twin of the backend's
// quantized/csv_safe.py. Exported CSVs carry dataset names and labels read
// from imported files; a spreadsheet runs a cell that starts with = + - @
// (or tab / CR) as a formula. A TEXT cell gets a leading `'` instead. A number
// written as text (negative, percent, grouped, complex) is left alone so it
// stays a number.

const TRIGGER = /^[=+\-@\t\r]/;

// The number forms an export or a copy writes, the twin of csv_safe.py;
// tests/fixtures/csv_formula_guard.json pins both.
const EXP = String.raw`(?:[eE][+-]?\d+)?`;
const MANTISSA = String.raw`(?:\d{1,3}(?:,\d{3})+(?:\.\d*)?|\d{1,3}(?:\.\d{3})+(?:,\d*)?|\d+(?:[.,]\d*)?|[.,]\d+)`;
const NUMBER = new RegExp(`^[+-]?${MANTISSA}${EXP}(?: ?%)?$`);
const PART = String.raw`(?:\d+\.?\d*|\.\d+)${EXP}`;
const COMPLEX = new RegExp(`^(?:[+-]? *${PART} *[+-] *(?:${PART})?[ij]|[+-]? *(?:${PART})?[ij])$`);

/** `text` with a leading `'` when it would start a spreadsheet formula. A
 *  number (-1.5, -12%, -1,234.5, -3 + 4i) stays a number. */
export function neutralizeFormula(text: string): string {
  return TRIGGER.test(text) && !NUMBER.test(text) && !COMPLEX.test(text) ? `'${text}` : text;
}

/** One RFC-4180 TEXT cell: formula-neutralized, then quoted when it holds a
 *  comma, quote, or newline. */
export function csvTextCell(text: string): string {
  const s = neutralizeFormula(text);
  return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

const HAZARD = /^"*[=+\-@]/;
const hazardous = (s: string): boolean => neutralizeFormula(s) !== s || (s.startsWith('"') && HAZARD.test(s));

/** One TAB-separated TEXT cell for the clipboard (a spreadsheet paste runs
 *  formulas too): tabs and line breaks become spaces, so a cell cannot open a
 *  further cell or row, then the formula guard. */
export function tsvCell(text: string): string {
  const s = text.replace(/[\t\r\n]+/g, " ");
  return hazardous(s) ? `'${s}` : s;
}

/** The inverse of the guard for the app's own paste: drops the `'` only where
 *  `tsvCell` would have added it. */
export function unguardCell(text: string): string {
  return text.startsWith("'") && hazardous(text.slice(1)) ? text.slice(1) : text;
}

/** `text` with a UTF-8 BOM in front when it holds a non-ASCII character, so
 *  Excel on Windows reads Å/⁻¹/µ right (the twin of csv_safe.with_excel_bom).
 *  ASCII stays byte-identical; a BOM already there is not doubled. */
export function withExcelBom(text: string): string {
  return text.startsWith("﻿") || !/[\u0080-￿]/.test(text) ? text : `﻿${text}`;
}

/** The Blob for a CSV download (see withExcelBom). */
export function csvBlob(text: string): Blob {
  return new Blob([withExcelBom(text)], { type: "text/csv" });
}
