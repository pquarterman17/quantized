// CSV formula-injection guard (OWASP), the client twin of the backend's
// quantized/csv_safe.py. Exported CSVs carry dataset names and labels read
// from imported files; a spreadsheet runs a cell that starts with = + - @
// (or tab / CR) as a formula. A TEXT cell gets a leading `'` instead. A number
// written as text (negative, percent, grouped, complex) is left alone so it
// stays a number.

const TRIGGER = /^[=+\-@]/;
// What a spreadsheet may drop before it parses a cell: controls and spaces
// (tab, CR, LF, NBSP), the byte-order mark, zero-width and bidi controls. The
// formula test reads the cell without them.
const IGNORABLE = /^[\u0000-\u0020\u007f-\u00a0\u00ad\u061c\u1680\u180e\u2000-\u200f\u2028-\u202f\u205f-\u206f\u3000\ufeff\ufff9-\ufffb]+/;
const core = (s: string): string => s.replace(IGNORABLE, "");

// The number forms an export or a copy writes, the twin of csv_safe.py;
// tests/fixtures/csv_formula_guard.json pins both.
const EXP = String.raw`(?:[eE][+-]?\d+)?`;
const MANTISSA = String.raw`(?:\d{1,3}(?:,\d{3})+(?:\.\d*)?|\d{1,3}(?:\.\d{3})+(?:,\d*)?|\d+(?:[.,]\d*)?|[.,]\d+)`;
const NUMBER = new RegExp(`^[+-]?${MANTISSA}${EXP}(?: ?%)?$`);
const PART = String.raw`(?:\d+\.?\d*|\.\d+)${EXP}`;
const COMPLEX = new RegExp(`^(?:[+-]? *${PART} *[+-] *(?:${PART})?[ij]|[+-]? *(?:${PART})?[ij])$`);

/** `text` with a leading `'` when it would start a spreadsheet formula, read
 *  past what a spreadsheet may drop (a leading tab or CR alone also counts).
 *  A number (-1.5, -12%, -1,234.5, -3 + 4i) stays a number. */
export function neutralizeFormula(text: string): string {
  const c = core(text);
  const risky = TRIGGER.test(c) || /^[\t\r]/.test(text);
  return risky && !NUMBER.test(c) && !COMPLEX.test(c) ? `'${text}` : text;
}

/** One RFC-4180 TEXT cell: formula-neutralized, then quoted when it holds a
 *  comma, quote, or newline. */
export function csvTextCell(text: string): string {
  const s = neutralizeFormula(text);
  return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

const HAZARD = /^"+[=+\-@]/; // quoted: a paste unwraps the quotes first
const hazardous = (s: string): boolean => neutralizeFormula(s) !== s || HAZARD.test(core(s));

/** Would the guard mark this clipboard cell? Leading apostrophes are read past,
 *  so a text that already looks guarded is marked again and survives the round
 *  trip. */
const marked = (s: string): boolean => hazardous(s.replace(/^'+/, ""));

/** One TAB-separated TEXT cell for the clipboard (a spreadsheet paste runs
 *  formulas too): tabs and line breaks become spaces, so a cell cannot open a
 *  further cell or row, then the formula guard. */
export function tsvCell(text: string): string {
  const s = text.replace(/[\t\r\n]+/g, " ");
  return marked(s) ? `'${s}` : s;
}

/** The exact inverse of the guard, for the app's own paste: drops one `'` only
 *  where `tsvCell` would have added it, so `unguardCell(tsvCell(s)) === s`.
 *  Text from elsewhere that has that very shape (`'=x`) reads the same way. */
export function unguardCell(text: string): string {
  return text.startsWith("'") && marked(text.slice(1)) ? text.slice(1) : text;
}

/** Clipboard text with every TAB- or line-separated cell unguarded, for an
 *  intake that hands the text on whole. Separators are kept as they are. */
export function unguardText(text: string): string {
  return text.split(/(\t|\r\n|\r|\n)/).map(unguardCell).join("");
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
