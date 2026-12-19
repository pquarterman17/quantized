// Reading a pasted cell as a number (worksheet paste, find / replace, a typed cell): the forms a formatted spreadsheet
// column actually contains, each accepted only when it has ONE meaning.
//
//   plain          12  -3.2  1e-3  1.0D+00          (lib/fortranNumber)
//   minus sign     \u22123.2 (Unicode minus)
//   accounting     (1,234)  ->  -1234
//   currency       $1,000.5   \u20ac 7.5   7.5\u20ac   (one symbol; the symbol is dropped, the unit is not converted)
//   percent        12%  ->  0.12   (the worksheet's own Percent format shows value x 100, so 0.12 round-trips as 12%)
//   grouped        1,000.5   1 000.5   1\u2009000.5   1'000.5
//   decimal comma  1,5   3,14   1.234,56   1 000,5
//
// THE COMMA. `1,234` is 1234 in a US sheet and 1.234 in a European one, so a comma is decided on the WHOLE pasted block,
// the way the file importer decides it per column (io/_grouped_number.py, io/_us_grouped.py: a column converts only when it
// PROVES its convention):
//   * US proof     a grouped cell with a point fraction (1,000.5) or two or more groups (1,234,567);
//   * decimal-comma proof  1,5  0,500  12,3456  1.234,56  1 000,5  (a comma that cannot be a thousands separator);
//   * both         the block is ambiguous: every comma cell is SKIPPED (fail closed), never guessed;
//   * neither      bare 1,234 keeps the worksheet's long-standing reading (thousands).
// In a decimal-comma block a point can only group, so 1.234 there may mean 1234 or 1.234: SKIPPED, never guessed.
// A lone typed cell is a block of one, so `1,5` reads 1.5 and `1,234` reads 1234.

import { toNumber } from "./fortranNumber";

/** `quantized.io._grouped_number.GROUPED`: pinned to it by tests/fixtures/paste_numbers/us_grouped.json. */
export const US_GROUPED = /^(?<sign>[+-]?)(?<num>[1-9]\d{0,2}(?:,\d{3})+(?<frac>\.\d+)?)$/;
export const isUsGrouped = (cell: string): boolean => US_GROUPED.test(cell);

// Group separators that are never a decimal mark: space, NBSP, thin / narrow NBSP, apostrophes.
const SEP = "[ \\u00a0\\u2009\\u202f'\\u2019]";
const SPACE_GROUPED = new RegExp(`^([+-]?\\d{1,3}(?:${SEP}\\d{3})+)([.,]\\d+)?$`);
const EU_GROUPED = /^[+-]?\d{1,3}(?:\.\d{3})+,\d+$/;
const POINT_GROUPED = /^[1-9]\d{0,2}(?:\.\d{3})+$/;
const DECIMAL_COMMA = /^[+-]?\d*,\d+$/;
const CURRENCY = "[$\\u20ac\\u00a3\\u00a5\\u20b9\\u20a9]";
const LEADING_CURRENCY = new RegExp(`^([+-]?)\\s?${CURRENCY}\\s?(.+)$`);
const TRAILING_CURRENCY = new RegExp(`^(.+?)\\s?${CURRENCY}$`);

export type CommaConvention = "us" | "decimal-comma" | "none" | "conflict";

/** What one cell says about its block's comma. */
type Evidence = "us" | "decimal-comma" | "bare-grouped" | null;

export interface Shape {
  /** The cell's number text with sign, symbols and wrappers removed. */
  core: string;
  negative: boolean;
  percent: boolean;
  currency: boolean;
  accounting: boolean;
}

/** Strip the wrappers a formatted cell carries (Unicode minus, accounting parentheses, one currency symbol, a percent sign). */
export function shapeOf(raw: string): Shape {
  let t = raw.trim().replace(/\u2212/g, "-");
  let accounting = false;
  let percent = false;
  let currency = false;
  let negative = false;
  const paren = /^\(\s*(.+?)\s*\)$/.exec(t);
  if (paren) { t = paren[1]!; accounting = true; }
  if (t.endsWith("%")) { t = t.slice(0, -1).trimEnd(); percent = true; }
  const lead = LEADING_CURRENCY.exec(t);
  const trail = lead ? null : TRAILING_CURRENCY.exec(t);
  if (lead) { t = lead[1]! + lead[2]!; currency = true; }
  else if (trail) { t = trail[1]!; currency = true; }
  if (t.startsWith("-")) { negative = true; t = t.slice(1); } else if (t.startsWith("+")) t = t.slice(1);
  return { core: t, negative: negative !== accounting, percent, currency, accounting };
}

function evidenceOf(c: string): Evidence {
  const m = US_GROUPED.exec(c);
  if (m) return m.groups!.frac || m.groups!.num!.split(",").length > 2 ? "us" : "bare-grouped";
  if (EU_GROUPED.test(c) || DECIMAL_COMMA.test(c)) return "decimal-comma";
  const s = SPACE_GROUPED.exec(c);
  if (s && s[2]?.startsWith(",")) return "decimal-comma";
  return null;
}

/** The comma convention a block of cells proves (see the header). */
export function blockConvention(cells: Iterable<string>): CommaConvention {
  let us = false;
  let eu = false;
  for (const raw of cells) {
    if (!/[,.]/.test(raw) && !/\s/.test(raw.trim())) continue;
    const s = shapeOf(raw);
    const e = evidenceOf(s.core);
    if (e === "us") us = true;
    else if (e === "decimal-comma") eu = true;
  }
  return us && eu ? "conflict" : us ? "us" : eu ? "decimal-comma" : "none";
}

export interface NumberRead {
  value: number;
  /** What was read beyond a plain number, for the paste status ("percent", "currency", "accounting", "decimal comma"). */
  forms: string[];
}

/** `raw` as a number under the block's comma convention, or null when it is not one (or its comma is ambiguous). A blank is NaN. */
export function readNumber(raw: string, conv: CommaConvention): NumberRead | null {
  const text = raw.trim();
  if (text === "") return { value: Number.NaN, forms: [] };
  const s = shapeOf(text);
  const forms: string[] = [];
  if (s.percent) forms.push("percent");
  if (s.currency) forms.push("currency");
  if (s.accounting) forms.push("accounting");
  let core = s.core;
  if (core === "" || /^[+-]/.test(core)) return null;
  if (conv === "decimal-comma" && POINT_GROUPED.test(core)) return null;
  const ev = evidenceOf(core);
  const spaced = SPACE_GROUPED.exec(core);
  if (spaced) {
    const dec = spaced[2];
    if (dec?.startsWith(",") && conv !== "decimal-comma") return null; // 1 000,5 beside a US-proved block: ambiguous
    core = spaced[1]!.replace(new RegExp(SEP, "g"), "") + (dec ? dec.replace(",", ".") : "");
    if (dec?.startsWith(",")) forms.push("decimal comma");
  } else if (ev === "us" || ev === "bare-grouped") {
    if (conv === "conflict") return null;
    if (conv === "decimal-comma") {
      if (ev === "us") return null; // cannot be: a US proof makes the block "conflict"
      core = core.replace(",", "."); // 1,234 in a decimal-comma block is 1.234
      forms.push("decimal comma");
    } else core = core.replace(/,/g, "");
  } else if (ev === "decimal-comma") {
    if (conv !== "decimal-comma") return null;
    core = core.replace(/\./g, "").replace(",", ".");
    forms.push("decimal comma");
  } else if (/[,\s']/.test(core)) return null;
  const n = toNumber(core);
  if (Number.isNaN(n)) return null;
  const signed = s.negative ? -n : n;
  return { value: s.percent ? signed / 100 : signed, forms };
}
